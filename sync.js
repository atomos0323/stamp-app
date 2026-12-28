// ネット(Firebase)とのやりとり。ログインと、記録の送り受けをしています。
// 「どこが変わったか」を調べる部分は app.js の「共有のしくみ」にあります。

// どの Firebase につなぐか。これはアプリを見分けるための番号で、パスワードではありません。
// 記録を守っているのは、Firebase の「ルール」(firestore.rules と同じ内容)です。
const firebaseConfig = {
  apiKey: 'AIzaSyB7QNPJynDEyWIy6qAJHfOCKd4shul5TVk',
  authDomain: 'stamp-app-7e354.firebaseapp.com',
  projectId: 'stamp-app-7e354',
  storageBucket: 'stamp-app-7e354.firebasestorage.app',
  messagingSenderId: '339031553385',
  appId: '1:339031553385:web:55e2dac34f62ca460eb9f8',
};
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';

let started = false;
async function start() {
  if (started) return;
  started = true;
  setShare('busy', '接続の準備をしています…');
  let App, Auth, Store;
  try {
    [App, Auth, Store] = await Promise.all(['app', 'auth', 'firestore'].map((name) => import(`${SDK}firebase-${name}.js`)));
  } catch (e) {
    // 電波がないとき。押した分は端末に残り、つながったときに送る
    started = false;
    setShare(shadow ? 'wait' : 'off', '今はネットにつながっていません。つながると自動で再開します。');
    return;
  }

  const app = App.initializeApp(firebaseConfig);
  const auth = Auth.getAuth(app);
  auth.languageCode = 'ja';
  // 電波がない間の変更を端末にためて、アプリを閉じても後で送れるようにする
  const db = Store.initializeFirestore(app, {
    localCache: Store.persistentLocalCache({ tabManager: Store.persistentMultipleTabManager() }),
  });
  const home = Store.doc(db, 'families', 'home');      // やること、ごほうび、設定
  const days = Store.collection(home, 'days');         // 日ごとの記録

  let stops = [];
  function stopListening() {
    stops.forEach((stop) => stop());
    stops = [];
    share.send = null;
  }

  function problem(e) {
    stopListening();
    console.error(e);
    setShare('error', e.code === 'permission-denied'
      ? '記録を読み書きする許可がありません。Firebaseの「ルール」を確認してください。'
      : `共有が止まりました。ページを開き直してください。(${e.code || e.message})`);
  }

  // 変更の一覧を、日ごとの書類にまとめて送る
  function write(list) {
    const docs = new Map();
    for (const { date, path, value } of list) {
      if (!docs.has(date)) docs.set(date, {});
      let box = docs.get(date);
      if (path.length === 2) box = box[path[0]] = box[path[0]] || {};
      box[path[path.length - 1]] = value === undefined ? Store.deleteField() : value;
    }
    const batch = Store.writeBatch(db);
    for (const [date, data] of docs) batch.set(date ? Store.doc(days, date) : home, data, { merge: true });
    return batch.commit();
  }

  function send(list, undo) {
    write(list).catch((e) => {
      // 断られた変更をなくさないように、端末の記録に戻してから止める
      problem(e);
      applyChanges(shadow, undo);
      setShadow(shadow);
      applyChanges(state, list);
      save();
      renderSoon();
    });
  }

  // ネットの記録を見はって、変わったら受け取る
  function listen() {
    let settings = null;
    let log = null;
    let ready = false; // ネット側の最新を一度受け取るまでは、端末にたまった古い控えを使わない
    const got = { home: false, days: false };
    const update = (name, snapshot) => {
      if (!snapshot.metadata.fromCache) got[name] = true;
      ready = ready || (got.home && got.days);
      if (ready && settings && log) {
        try { receiveShared({ ...settings, days: log }); } catch (e) { return problem(e); }
      }
      if (!ready) return setShare('wait', '最新の記録を確認しています…');
      const waiting = snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites;
      return setShare(waiting ? 'wait' : 'on', waiting ? '電波を待っています。押した分は、つながると送られます。' : '共有しています');
    };
    share.send = send;
    pushChanges(); // つながっていない間に押した分を送る
    const options = { includeMetadataChanges: true };
    stops = [
      Store.onSnapshot(home, options, (snapshot) => {
        if (snapshot.exists()) settings = snapshot.data();
        else if (!snapshot.metadata.fromCache) return problem(new Error('共有の記録が見つかりません'));
        return update('home', snapshot);
      }, problem),
      Store.onSnapshot(days, options, (snapshot) => {
        log = Object.fromEntries(snapshot.docs.map((d) => [d.id, d.data()]));
        update('days', snapshot);
      }, problem),
    ];
  }

  // このスマホで初めて共有するとき
  async function firstTime() {
    const snapshot = await Store.getDocFromServer(home);
    if (!snapshot.exists()) {
      // まだ誰も共有していない → このスマホの記録を元にする。
      // 設定の書類を最後に送るので、途中で切れても次に最初からやり直せる
      const mine = copy(state);
      const dates = Object.keys(mine.days);
      for (let i = 0; i < dates.length; i += 400) {
        const batch = Store.writeBatch(db);
        for (const date of dates.slice(i, i + 400)) batch.set(Store.doc(days, date), mine.days[date]);
        await batch.commit();
      }
      await Store.setDoc(home, Object.fromEntries(SHARED.map((k) => [k, mine[k]])));
      setShadow(mine);
      return true;
    }
    const all = await Store.getDocsFromServer(days);
    const remote = checkState({
      ...snapshot.data(), v: 4, sound: state.sound, days: Object.fromEntries(all.docs.map((d) => [d.id, d.data()])),
    });
    return new Promise((done) => {
      const choose = (yes) => { closeDialog(); done(yes); };
      openDialog('共有の記録に合わせる', el('h2', {}, '共有の記録に合わせますか？'),
        el('p', {}, `共有の記録は ${remote.points} ポイントです。このスマホの記録(${state.points} ポイント)は、共有の記録に置きかわります。`),
        el('div', { class: 'choices' }, el('button', { onclick: () => choose(false) }, 'やめる'),
          el('button', {
            class: 'main',
            onclick: () => {
              localStorage.setItem(`${SAVE_KEY}-before-share`, JSON.stringify(state)); // 念のため、置きかえる前の記録を残す
              state = copy(remote);
              setShadow(remote);
              save();
              choose(true);
              renderSoon();
            },
          }, '合わせる')));
      dialogLocked = true;
    });
  }

  let connecting = false;
  Auth.onAuthStateChanged(auth, async (user) => {
    stopListening();
    if (!user) {
      setShare(shadow ? 'login' : 'off', shadow ? '共有が止まっています。もう一度ログインしてください。' : 'まだ共有していません。');
      return;
    }
    if (connecting) return;
    connecting = true;
    try {
      if (!shadow) {
        setShare('busy', '共有の記録を確認しています…');
        if (!await firstTime()) { await Auth.signOut(auth); return; }
      }
      listen();
    } catch (e) {
      problem(e);
    } finally {
      connecting = false;
    }
  });

  const REASONS = {
    'auth/invalid-credential': 'メールアドレスかパスワードが違います。',
    'auth/wrong-password': 'メールアドレスかパスワードが違います。',
    'auth/user-not-found': 'メールアドレスかパスワードが違います。',
    'auth/invalid-email': 'メールアドレスの形が正しくありません。',
    'auth/too-many-requests': '何度も間違えたため、少しの間ログインできません。時間をおいてください。',
    'auth/network-request-failed': 'ネットにつながりませんでした。',
    'auth/user-disabled': 'このログインは止められています。',
  };
  const reason = (e) => REASONS[e.code] || `うまくいきませんでした。(${e.code || e.message})`;

  share.login = async (email, password) => {
    setShare('busy', 'ログインしています…');
    try {
      await Auth.signInWithEmailAndPassword(auth, email, password);
    } catch (e) {
      setShare(shadow ? 'login' : 'off', reason(e));
    }
  };
  share.logout = async () => {
    stopListening();
    setShadow(null);
    await Auth.signOut(auth);
    setShare('off', 'まだ共有していません。');
  };
  share.reset = async (email) => {
    try {
      await Auth.sendPasswordResetEmail(auth, email);
      toast('登録があれば、案内のメールが届きます', false, 4000);
    } catch (e) {
      toast(reason(e), false, 4000);
    }
  };
  if (view === 'parent') renderSoon();
}

window.addEventListener('online', start);
start();
