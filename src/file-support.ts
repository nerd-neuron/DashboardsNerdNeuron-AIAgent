import type { AgentConfig } from "./types";

/** Text formats the model can actually read. Images are never accepted. */
export const DEFAULT_ACCEPT = [".txt", ".md", ".markdown", ".csv", ".tsv", ".log", ".docx"];

export const DEFAULT_MAX_SIZE_MB = 5;

export function fileUploadEnabled(config: AgentConfig): boolean {
  return config.fileUpload?.enabled !== false;
}

export function acceptedExtensions(config: AgentConfig): string[] {
  const accept = config.fileUpload?.accept;
  return accept && accept.length > 0 ? accept.map((ext) => ext.toLowerCase()) : DEFAULT_ACCEPT;
}

export function maxSizeMb(config: AgentConfig): number {
  return config.fileUpload?.maxSizeMb ?? DEFAULT_MAX_SIZE_MB;
}

/** The `accept` attribute value for a native file input. */
export function acceptAttribute(config: AgentConfig): string {
  return acceptedExtensions(config).join(",");
}

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot >= 0 ? filename.slice(dot).toLowerCase() : "";
}

/** Validate a picked/dropped file against the accepted formats and size. */
export function validateFile(config: AgentConfig, file: File): string | null {
  const extensions = acceptedExtensions(config);
  if (!extensions.includes(extensionOf(file.name))) {
    return `“${file.name}” isn’t a supported text file. Allowed: ${extensions.join(", ")}.`;
  }
  const limit = maxSizeMb(config);
  if (file.size > limit * 1024 * 1024) {
    return `“${file.name}” is too large (max ${limit} MB).`;
  }
  return null;
}

export function formatBytes(bytes: number | undefined): string {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
