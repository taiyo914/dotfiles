// 0.5 秒ごとに動画の明るさを測る
const SAMPLE_INTERVAL_MS = 500;

// 動画の明るさ（0〜255）がこの値を超えたらライトテーマ、下回ったらダークテーマにする。2つの値の間ではテーマを変えない
const TO_LIGHT_BRIGHTNESS = 140;
const TO_DARK_BRIGHTNESS = 110;

// 切り替える側の明るさが 3 秒以上続いたときだけテーマを変える。場面の切り替わりでテーマがちらつかないようにするため
const SWITCH_DELAY_MS = 3000;

// テーマを切り替えるとき、切り替え前の画面から切り替え後の画面へ 1 秒かけて少しずつ入れ替える
const THEME_TRANSITION_MS = 1000;

const html = document.documentElement;
const sampleCanvas = document.createElement('canvas');
sampleCanvas.width = 16;
sampleCanvas.height = 9;
const sampleContext = sampleCanvas.getContext('2d', { willReadFrequently: true });
let switchPendingSince = null;

// 動画の今のフレームを小さく縮めて、明るさの平均を返す
function measureVideoBrightness() {
  const video = document.querySelector('video.html5-main-video');
  if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;

  sampleContext.drawImage(video, 0, 0, sampleCanvas.width, sampleCanvas.height);
  const { data } = sampleContext.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height);
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    total += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  return total / (data.length / 4);
}

// YouTube のテーマを、画面を少しずつ入れ替えながら切り替える。Ambient light for YouTube 本体と同じく、dark 属性を付け外ししてから上部のヘッダーの色を合わせ直す
// 要素ごとに CSS の transition で色を変えると、YouTube は要素が数千個あってページが数秒固まるので、画面全体を画像として入れ替える View Transition を使う
function setLightTheme(toLight) {
  const applyTheme = () => {
    html.toggleAttribute('dark', !toLight);
    document.querySelector('ytd-app')?.setMastheadTheme?.();
  };
  if (!document.startViewTransition) {
    applyTheme();
    return;
  }

  html.style.setProperty('--ambient-auto-theme-transition-duration', `${THEME_TRANSITION_MS}ms`);
  html.toggleAttribute('data-ambient-auto-theme-transition', true);
  document.startViewTransition(applyTheme).finished.finally(() => {
    html.toggleAttribute('data-ambient-auto-theme-transition', false);
  });
}

// アンビエントライトが点いているときだけ、動画の明るさに合わせてテーマを切り替える
function updateTheme() {
  if (!html.hasAttribute('data-ambientlight-enabled')) return;

  const brightness = measureVideoBrightness();
  if (brightness === null) return;

  const isLight = !html.hasAttribute('dark');
  const shouldBeLight = isLight
    ? brightness > TO_DARK_BRIGHTNESS
    : brightness > TO_LIGHT_BRIGHTNESS;
  if (shouldBeLight === isLight) {
    switchPendingSince = null;
    return;
  }

  switchPendingSince ??= performance.now();
  if (performance.now() - switchPendingSince < SWITCH_DELAY_MS) return;

  switchPendingSince = null;
  setLightTheme(shouldBeLight);
}

setInterval(updateTheme, SAMPLE_INTERVAL_MS);
