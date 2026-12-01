// 알림음(V1-606). 파일 없이 Web Audio로 짧은 두 음을 낸다.
// 브라우저 자동 재생 정책 때문에 사용자가 화면을 한 번도 누르지 않았으면 소리가 나지 않을 수 있다.
// 소리가 나지 않아도 시각 알림은 그대로 뜬다.

let context: AudioContext | null = null;

export function playAlertSound() {
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    const start = context.currentTime;
    [880, 660].forEach((frequency, index) => {
      const oscillator = context!.createOscillator();
      const gain = context!.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start + index * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.2, start + index * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + index * 0.18 + 0.16);
      oscillator.connect(gain).connect(context!.destination);
      oscillator.start(start + index * 0.18);
      oscillator.stop(start + index * 0.18 + 0.17);
    });
  } catch {
    // 소리를 낼 수 없는 환경이다. 시각 알림만 유지한다.
  }
}
