"use client";

import { Button, cn } from "@cntyclub/ui-react";
import { CheckIcon, Loader2Icon, PauseIcon, PlayIcon, SquareIcon, Trash2Icon } from "lucide-react";
import { motion } from "motion/react";
import * as React from "react";

export interface AgentVoiceRecorderProps {
  /** Hard cap in seconds — recording auto-stops here (backend source of truth). */
  maxSeconds: number;
  /** Send the recorded clip for transcription; resolves to the transcript text. */
  transcribe: (audio: Blob) => Promise<string>;
  /** Confirmed + transcribed: hand the text back to the composer (append). */
  onDone: (text: string) => void;
  /** Cancelled (trash) or recording failed — return to the normal composer. */
  onCancel: () => void;
  /** Surface a user-facing error (mic denied, transcription failed). */
  onError: (message: string) => void;
}

type Phase = "recording" | "review" | "transcribing";

/** Number of bars in the live level meter. */
const BAR_COUNT = 40;

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const type of ["audio/webm", "audio/mp4", "audio/ogg"]) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

/**
 * In-composer voice capture. Mounts already "recording" (the mic button in the
 * composer starts it): shows a live timer that auto-stops at `maxSeconds`, then a
 * review bar (play back · confirm · cancel). Confirm transcribes and appends the
 * text to the composer; cancel/trash discards and returns to typing. The audio is
 * never uploaded except on confirm, and the backend never persists it.
 */
export function AgentVoiceRecorder({ maxSeconds, transcribe, onDone, onCancel, onError }: AgentVoiceRecorderProps) {
  const [phase, setPhase] = React.useState<Phase>("recording");
  const [elapsed, setElapsed] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);

  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const blobRef = React.useRef<Blob | null>(null);
  const audioUrlRef = React.useRef<string | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  // Live level meter (ChatGPT-style scrolling bars).
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const audioContextRef = React.useRef<AudioContext | null>(null);
  const analyserRef = React.useRef<AnalyserNode | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const levelsRef = React.useRef<number[]>(new Array(BAR_COUNT).fill(0));
  // Latest onError without retriggering the start effect.
  const onErrorRef = React.useRef(onError);
  onErrorRef.current = onError;

  const stopMeter = React.useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    analyserRef.current = null;
    const ctx = audioContextRef.current;
    audioContextRef.current = null;
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
  }, []);

  const stopTracks = React.useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopMeter();
  }, [stopMeter]);

  // Tap the mic stream through a Web-Audio analyser and animate a scrolling
  // bar meter driven by the live signal amplitude (like ChatGPT's voice input).
  const startMeter = React.useCallback((stream: MediaStream) => {
    const Ctor: typeof AudioContext | undefined =
      typeof window === "undefined"
        ? undefined
        : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    let context: AudioContext;
    try {
      context = new Ctor();
    } catch {
      return;
    }
    audioContextRef.current = context;
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.75;
    source.connect(analyser);
    analyserRef.current = analyser;
    levelsRef.current = new Array(BAR_COUNT).fill(0);

    const buffer = new Uint8Array(analyser.fftSize);

    const draw = () => {
      const canvas = canvasRef.current;
      const activeAnalyser = analyserRef.current;
      if (!canvas || !activeAnalyser) return;
      const ctx2d = canvas.getContext("2d");
      if (!ctx2d) return;

      activeAnalyser.getByteTimeDomainData(buffer);
      let sumSquares = 0;
      for (let i = 0; i < buffer.length; i += 1) {
        const centered = (buffer[i] - 128) / 128;
        sumSquares += centered * centered;
      }
      const rms = Math.sqrt(sumSquares / buffer.length);
      // Boost + clamp so quiet speech still reads without clipping the loud end.
      const level = Math.min(1, rms * 3.2);

      const levels = levelsRef.current;
      levels.push(level);
      levels.shift();

      const dpr = Math.min(2, typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);
      const cssWidth = canvas.clientWidth || 1;
      const cssHeight = canvas.clientHeight || 1;
      const pxWidth = Math.round(cssWidth * dpr);
      const pxHeight = Math.round(cssHeight * dpr);
      if (canvas.width !== pxWidth) canvas.width = pxWidth;
      if (canvas.height !== pxHeight) canvas.height = pxHeight;

      ctx2d.clearRect(0, 0, pxWidth, pxHeight);
      ctx2d.fillStyle = getComputedStyle(canvas).color || "currentColor";

      const gap = Math.max(1, pxWidth / BAR_COUNT / 3);
      const barWidth = Math.max(1, (pxWidth - gap * (BAR_COUNT - 1)) / BAR_COUNT);
      const midY = pxHeight / 2;
      const minBar = Math.max(1, dpr);
      const radius = barWidth / 2;

      for (let i = 0; i < BAR_COUNT; i += 1) {
        const value = levels[i];
        const barHeight = Math.max(minBar, value * pxHeight);
        const x = i * (barWidth + gap);
        const y = midY - barHeight / 2;
        if (typeof ctx2d.roundRect === "function") {
          ctx2d.beginPath();
          ctx2d.roundRect(x, y, barWidth, barHeight, Math.min(radius, barHeight / 2));
          ctx2d.fill();
        } else {
          ctx2d.fillRect(x, y, barWidth, barHeight);
        }
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
  }, []);

  // Begin capturing on mount; clean everything up on unmount.
  React.useEffect(() => {
    let cancelled = false;

    void (async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        onErrorRef.current("Voice recording isn't supported in this browser.");
        onCancel();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        startMeter(stream);
        const mimeType = pickMimeType();
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        recorderRef.current = recorder;
        chunksRef.current = [];
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunksRef.current.push(event.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: mimeType || "audio/webm" });
          blobRef.current = blob;
          if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
          audioUrlRef.current = URL.createObjectURL(blob);
          setPhase("review");
        };
        recorder.start();
        timerRef.current = setInterval(() => {
          setElapsed((current) => {
            const next = current + 1;
            if (next >= maxSeconds) stopRecording();
            return next;
          });
        }, 1000);
      } catch {
        onErrorRef.current("Microphone access was blocked. Enable it to record.");
        onCancel();
      }
    })();

    return () => {
      cancelled = true;
      stopTracks();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          /* already stopped */
        }
      }
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function stopRecording() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stopTracks();
  }

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play();
      setPlaying(true);
    } else {
      audio.pause();
      setPlaying(false);
    }
  };

  const confirm = async () => {
    const blob = blobRef.current;
    if (!blob || blob.size === 0) {
      onError("The recording was empty.");
      onCancel();
      return;
    }
    setPhase("transcribing");
    try {
      const text = await transcribe(blob);
      onDone(text.trim());
    } catch {
      onError("Transcription failed. Please try again.");
      setPhase("review");
    }
  };

  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="flex min-h-8 flex-1 items-center gap-2 px-1"
      initial={{ opacity: 0, y: 4 }}
      transition={{ duration: 0.15 }}
    >
      {phase === "recording" ? (
        <>
          <span className="flex shrink-0 items-center gap-2 text-sm">
            <motion.span
              animate={{ opacity: [1, 0.35, 1] }}
              className="size-2.5 rounded-full bg-destructive"
              transition={{ duration: 1.2, repeat: Infinity }}
            />
            <span className="font-medium tabular-nums">{formatClock(elapsed)}</span>
          </span>
          {/* Live signal meter — scrolls right-to-left; color follows text-foreground. */}
          <canvas aria-hidden className="h-6 min-w-0 flex-1 text-foreground/80" ref={canvasRef} />
          <Button aria-label="Discard recording" onClick={onCancel} size="icon-sm" type="button" variant="ghost">
            <Trash2Icon />
          </Button>
          <Button aria-label="Stop recording" onClick={stopRecording} size="icon-sm" type="button">
            <SquareIcon />
          </Button>
        </>
      ) : null}

      {phase === "review" ? (
        <>
          {/* Hidden audio element drives playback of the recorded clip. */}
          <audio onEnded={() => setPlaying(false)} ref={audioRef} src={audioUrlRef.current ?? undefined} />
          <Button aria-label={playing ? "Pause" : "Play recording"} onClick={togglePlayback} size="icon-sm" type="button" variant="ghost">
            {playing ? <PauseIcon /> : <PlayIcon />}
          </Button>
          <span className="text-muted-foreground text-sm tabular-nums">{formatClock(elapsed)}</span>
          <span className="flex-1" />
          <Button aria-label="Discard recording" onClick={onCancel} size="icon-sm" type="button" variant="ghost">
            <Trash2Icon />
          </Button>
          <Button aria-label="Use recording" className="rounded-full before:rounded-full" onClick={() => void confirm()} size="icon-sm" type="button">
            <CheckIcon />
          </Button>
        </>
      ) : null}

      {phase === "transcribing" ? (
        <span className={cn("flex flex-1 items-center gap-2 text-muted-foreground text-sm")}>
          <Loader2Icon className="size-4 animate-spin" />
          Transcribing…
        </span>
      ) : null}
    </motion.div>
  );
}
