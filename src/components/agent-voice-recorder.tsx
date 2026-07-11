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
  // Latest onError without retriggering the start effect.
  const onErrorRef = React.useRef(onError);
  onErrorRef.current = onError;

  const stopTracks = React.useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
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
          <span className="flex items-center gap-2 text-sm">
            <motion.span
              animate={{ opacity: [1, 0.35, 1] }}
              className="size-2.5 rounded-full bg-destructive"
              transition={{ duration: 1.2, repeat: Infinity }}
            />
            <span className="font-medium tabular-nums">{formatClock(elapsed)}</span>
            <span className="text-muted-foreground">/ {formatClock(maxSeconds)}</span>
          </span>
          <span className="flex-1" />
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
