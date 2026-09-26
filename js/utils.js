// Utility functions for the app

// Toast notification system
class Toast {
  static show(message, type = 'success', duration = 3000) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    
    // Remove existing type classes
    toast.classList.remove('success', 'error', 'info', 'warning');
    
    // Add the current type class and show
    toast.className = `toast show ${type}`;
    
    setTimeout(() => {
      toast.classList.remove('show');
    }, duration);
  }

  static success(message, duration = 3000) {
    this.show(message, 'success', duration);
  }

  static error(message, duration = 4000) {
    this.show(message, 'error', duration);
  }

  static info(message, duration = 3000) {
    this.show(message, 'info', duration);
  }

  static warning(message, duration = 3500) {
    this.show(message, 'warning', duration);
  }
}

// Loading overlay management
class LoadingManager {
  static show(text = 'Processing...') {
    const overlay = document.getElementById('loadingOverlay');
    const loadingText = document.getElementById('loadingText');
    loadingText.textContent = text;
    overlay.classList.remove('hidden');
  }

  static hide() {
    const overlay = document.getElementById('loadingOverlay');
    overlay.classList.add('hidden');
  }

  static setText(text) {
    const loadingText = document.getElementById('loadingText');
    loadingText.textContent = text;
  }
}

// File utilities
class FileUtils {
  static downloadJSON(data, filename = 'whisper-config.json') {
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  static readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = e => resolve(e.target.result);
      reader.onerror = reject;
      reader.readAsText(file);
    });
  }
}

// Audio utilities
class AudioUtils {
  static async requestMicrophoneAccess() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      return stream;
    } catch (error) {
      console.error('Microphone access denied:', error);
      throw new Error('Microphone access is required for recording');
    }
  }

  // Transcode any browser-recorded audio (webm/opus, ogg, mp4, wav) into
  // a format llama.cpp's miniaudio backend accepts. Prefers MP3 32kbps mono
  // (≈8× smaller than WAV, no perceptible loss for speech) via the
  // vendored lamejs; falls back to WAV if lamejs isn't loaded or encoding
  // fails; returns the original blob if Web Audio API is unavailable.
  static async convertToMp3(audioBlob) {
    if (audioBlob && audioBlob.type && /mpeg|mp3/i.test(audioBlob.type)) {
      return audioBlob;
    }

    if (window.lamejs) {
      try {
        return await AudioUtils.encodeMp3(audioBlob);
      } catch (err) {
        console.warn('MP3 encoding failed, falling back to WAV:', err);
      }
    } else {
      console.warn('lamejs not loaded — falling back to WAV');
    }

    return AudioUtils.convertToWav(audioBlob);
  }

  static async encodeMp3(audioBlob) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API unavailable');
    }

    const arrayBuffer = await audioBlob.arrayBuffer();
    const audioCtx = new AudioCtx();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

    const numSamples = audioBuffer.length;
    let mono;
    if (audioBuffer.numberOfChannels === 1) {
      mono = audioBuffer.getChannelData(0);
    } else {
      mono = new Float32Array(numSamples);
      for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
        const data = audioBuffer.getChannelData(ch);
        for (let i = 0; i < numSamples; i++) mono[i] += data[i];
      }
      for (let i = 0; i < numSamples; i++) mono[i] /= audioBuffer.numberOfChannels;
    }

    const int16 = new Int16Array(numSamples);
    for (let i = 0; i < numSamples; i++) {
      const s = Math.max(-1, Math.min(1, mono[i]));
      int16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }

    const encoder = new window.lamejs.Mp3Encoder(1, audioBuffer.sampleRate, 32);
    const blockSize = 1152;
    const parts = [];
    for (let i = 0; i < int16.length; i += blockSize) {
      const chunk = int16.subarray(i, i + blockSize);
      const mp3buf = encoder.encodeBuffer(chunk);
      if (mp3buf.length > 0) parts.push(mp3buf);
    }
    const tail = encoder.flush();
    if (tail.length > 0) parts.push(tail);

    await audioCtx.close();
    return new Blob(parts, { type: 'audio/mpeg' });
  }

  // WAV fallback path — decode browser audio, mix to mono, write a
  // 16-bit PCM WAV header + samples. Lossless but ~8× larger than MP3.
  static async convertToWav(audioBlob) {
    if (audioBlob && audioBlob.type && audioBlob.type.includes('wav')) {
      return audioBlob;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      console.warn('Web Audio API unavailable — sending original blob');
      return audioBlob;
    }

    try {
      const arrayBuffer = await audioBlob.arrayBuffer();
      const audioCtx = new AudioCtx();
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

      const numSamples = audioBuffer.length;
      let mono;
      if (audioBuffer.numberOfChannels === 1) {
        mono = audioBuffer.getChannelData(0);
      } else {
        mono = new Float32Array(numSamples);
        for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
          const data = audioBuffer.getChannelData(ch);
          for (let i = 0; i < numSamples; i++) mono[i] += data[i];
        }
        for (let i = 0; i < numSamples; i++) mono[i] /= audioBuffer.numberOfChannels;
      }

      const wav = AudioUtils.encodeWavPcm16(mono, audioBuffer.sampleRate);
      await audioCtx.close();
      return new Blob([wav], { type: 'audio/wav' });
    } catch (err) {
      console.warn('Audio decode/encode failed — sending original blob:', err);
      return audioBlob;
    }
  }

  static encodeWavPcm16(samples, sampleRate) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const writeAscii = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };

    writeAscii(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);   // PCM
    view.setUint16(22, 1, true);   // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);   // block align
    view.setUint16(34, 16, true);  // bits per sample
    writeAscii(36, 'data');
    view.setUint32(40, samples.length * 2, true);

    let offset = 44;
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      offset += 2;
    }
    return buffer;
  }

  static async createAudioFile(chunks, mimeType = 'audio/wav') {
    const blob = new Blob(chunks, { type: mimeType });
    return blob;
  }
}

// DOM utilities
class DOMUtils {
  static show(element) {
    if (typeof element === 'string') {
      element = document.getElementById(element);
    }
    element?.classList.remove('hidden');
  }

  static hide(element) {
    if (typeof element === 'string') {
      element = document.getElementById(element);
    }
    element?.classList.add('hidden');
  }

  static toggle(element) {
    if (typeof element === 'string') {
      element = document.getElementById(element);
    }
    element?.classList.toggle('hidden');
  }

  static addClass(element, className) {
    if (typeof element === 'string') {
      element = document.getElementById(element);
    }
    element?.classList.add(className);
  }

  static removeClass(element, className) {
    if (typeof element === 'string') {
      element = document.getElementById(element);
    }
    element?.classList.remove(className);
  }

  static hasClass(element, className) {
    if (typeof element === 'string') {
      element = document.getElementById(element);
    }
    return element?.classList.contains(className) || false;
  }
}

// Clipboard utilities
class ClipboardUtils {
  static async copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      // Fallback for older browsers
      try {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        const successful = document.execCommand('copy');
        document.body.removeChild(textArea);
        return successful;
      } catch (fallbackError) {
        console.error('Clipboard copy failed:', fallbackError);
        return false;
      }
    }
  }
}

// Validation utilities
class ValidationUtils {
  static isValidURL(string) {
    try {
      new URL(string);
      return true;
    } catch (_) {
      return false;
    }
  }

  static isValidJSON(string) {
    try {
      JSON.parse(string);
      return true;
    } catch (_) {
      return false;
    }
  }

  static sanitizeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
}

// Debounce utility
function debounce(func, wait, immediate) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      timeout = null;
      if (!immediate) func(...args);
    };
    const callNow = immediate && !timeout;
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
    if (callNow) func(...args);
  };
}

// Throttle utility
function throttle(func, limit) {
  let inThrottle;
  return function(...args) {
    if (!inThrottle) {
      func.apply(this, args);
      inThrottle = true;
      setTimeout(() => inThrottle = false, limit);
    }
  };
}

// Event emitter for loose coupling
class EventEmitter {
  constructor() {
    this.events = {};
  }

  on(event, callback) {
    if (!this.events[event]) {
      this.events[event] = [];
    }
    this.events[event].push(callback);
  }

  off(event, callback) {
    if (this.events[event]) {
      this.events[event] = this.events[event].filter(cb => cb !== callback);
    }
  }

  emit(event, data) {
    if (this.events[event]) {
      this.events[event].forEach(callback => callback(data));
    }
  }
}

// Global event emitter
window.eventEmitter = new EventEmitter();

// Make utilities globally available
window.Toast = Toast;
window.LoadingManager = LoadingManager;
window.FileUtils = FileUtils;
window.AudioUtils = AudioUtils;
window.DOMUtils = DOMUtils;
window.ClipboardUtils = ClipboardUtils;
window.ValidationUtils = ValidationUtils;
window.debounce = debounce;
window.throttle = throttle;
