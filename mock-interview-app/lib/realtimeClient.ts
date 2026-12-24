// Browser side of a live voice conversation: WebRTC to the OpenAI Realtime API with a short-lived key.

export type RealtimeEvent = { type: string; [k: string]: unknown };

export interface RealtimeCall {
  send(event: RealtimeEvent): void;
  setMuted(muted: boolean): void;
  close(): void;
  /** Microphone level 0-1 (for the meter). */
  micLevel(): number;
  /** Interviewer audio level 0-1 (drives the avatar). */
  voiceLevel(): number;
}

function meter(ctx: AudioContext, stream: MediaStream) {
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const buf = new Uint8Array(analyser.fftSize);
  return () => {
    analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += ((v - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(sum / buf.length) * 4);
  };
}

/**
 * Opens the call: asks for the microphone, connects, and plays the interviewer's voice.
 * Must be started from a click (browsers only allow audio after a user gesture).
 */
export async function startRealtimeCall({
  key,
  onEvent,
  onOpen,
  onDrop,
}: {
  key: string;
  onEvent: (e: RealtimeEvent) => void;
  onOpen: () => void;
  onDrop: (why: string) => void;
}): Promise<RealtimeCall> {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const pc = new RTCPeerConnection();
  const ctx = new AudioContext();
  const audio = new Audio();
  audio.autoplay = true;
  let voice: (() => number) | null = null;
  let closed = false;

  pc.ontrack = (e) => {
    audio.srcObject = e.streams[0];
    void audio.play().catch(() => {});
    voice = meter(ctx, e.streams[0]);
  };
  pc.onconnectionstatechange = () => {
    if (!closed && (pc.connectionState === "failed" || pc.connectionState === "disconnected")) onDrop("The connection to the interviewer dropped.");
  };
  mic.getTracks().forEach((t) => pc.addTrack(t, mic));
  const micMeter = meter(ctx, mic);

  const dc = pc.createDataChannel("oai-events");
  dc.onopen = onOpen;
  dc.onmessage = (m) => {
    try {
      onEvent(JSON.parse(m.data as string));
    } catch {
      /* ignore non-JSON */
    }
  };

  const close = () => {
    if (closed) return;
    closed = true;
    try {
      dc.close();
    } catch {}
    pc.close();
    mic.getTracks().forEach((t) => t.stop());
    audio.srcObject = null;
    void ctx.close().catch(() => {});
  };

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const res = await fetch("https://api.openai.com/v1/realtime/calls", {
      method: "POST",
      body: offer.sdp,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/sdp" },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`OpenAI refused the call (${res.status})${body.match(/"message"\s*:\s*"([^"]{1,160})/)?.[1] ? `: ${body.match(/"message"\s*:\s*"([^"]{1,160})/)![1]}` : ""}`);
    }
    await pc.setRemoteDescription({ type: "answer", sdp: await res.text() });
  } catch (e) {
    close();
    throw e;
  }

  return {
    send: (event) => {
      if (dc.readyState === "open") dc.send(JSON.stringify(event));
    },
    setMuted: (muted) => mic.getAudioTracks().forEach((t) => (t.enabled = !muted)),
    close,
    micLevel: micMeter,
    voiceLevel: () => (voice ? voice() : 0),
  };
}
