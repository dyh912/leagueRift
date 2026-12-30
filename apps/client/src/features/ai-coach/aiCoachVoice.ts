export interface VoiceSpeakOptions {
  enabled: boolean;
  rate: number;
  volume: number;
}

export function isSpeechSynthesisAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

export function speakCoachText(text: string, options: VoiceSpeakOptions): boolean {
  const clean = text.trim();
  if (!options.enabled || !clean || !isSpeechSynthesisAvailable()) {
    return false;
  }
  try {
    const synth = window.speechSynthesis;
    const utterance = new window.SpeechSynthesisUtterance(clean);
    utterance.lang = "zh-CN";
    utterance.rate = Math.max(0.7, Math.min(1.5, Number.isFinite(options.rate) ? options.rate : 1.05));
    utterance.volume = Math.max(0, Math.min(1, Number.isFinite(options.volume) ? options.volume : 0.85));
    const voices = synth.getVoices?.() ?? [];
    const zhVoice = voices.find((voice) => voice.lang.toLowerCase().startsWith("zh"));
    if (zhVoice) {
      utterance.voice = zhVoice;
    }
    if (synth.speaking && synth.pending) {
      synth.cancel();
    }
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopCoachSpeech(): void {
  if (!isSpeechSynthesisAvailable()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // 忽略语音取消异常
  }
}
