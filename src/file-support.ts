import type { AgentConfig } from "./types";

/** Text formats the model can read directly. */
export const DEFAULT_ACCEPT = [".txt", ".md", ".markdown", ".csv", ".tsv", ".log", ".docx"];

/** Image formats accepted when the agent has a Vision provider (screenshot → description). */
export const IMAGE_ACCEPT = [".png", ".jpg", ".jpeg", ".webp", ".gif"];

export const DEFAULT_MAX_SIZE_MB = 5;
export const DEFAULT_IMAGE_MAX_SIZE_MB = 10;

/**
 * Backend-driven media capabilities for the agent (from GET /agent-mode/config/).
 * Vision/voice are gated by the backend — the agent must have the matching provider
 * configured — so these come from the fetched config, not the local AgentConfig.
 */
export interface MediaCapabilities {
  visionEnabled?: boolean;
  visionMaxMb?: number;
}

export function fileUploadEnabled(config: AgentConfig): boolean {
  return config.fileUpload?.enabled !== false;
}

/** Text extensions the agent accepts (empty when text upload is disabled). */
export function textExtensions(config: AgentConfig): string[] {
  if (!fileUploadEnabled(config)) return [];
  const accept = config.fileUpload?.accept;
  return accept && accept.length > 0 ? accept.map((ext) => ext.toLowerCase()) : DEFAULT_ACCEPT;
}

/** Every extension the composer accepts — text (if enabled) plus images (if vision on). */
export function acceptedExtensions(config: AgentConfig, caps?: MediaCapabilities): string[] {
  const extensions = [...textExtensions(config)];
  if (caps?.visionEnabled) extensions.push(...IMAGE_ACCEPT);
  return extensions;
}

export function maxSizeMb(config: AgentConfig): number {
  return config.fileUpload?.maxSizeMb ?? DEFAULT_MAX_SIZE_MB;
}

/** Whether attaching anything is possible: text upload OR image (vision) upload. */
export function attachmentsEnabled(config: AgentConfig, caps?: MediaCapabilities): boolean {
  return fileUploadEnabled(config) || Boolean(caps?.visionEnabled);
}

/** The `accept` attribute value for a native file input. */
export function acceptAttribute(config: AgentConfig, caps?: MediaCapabilities): string {
  return acceptedExtensions(config, caps).join(",");
}

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot >= 0 ? filename.slice(dot).toLowerCase() : "";
}

export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || IMAGE_ACCEPT.includes(extensionOf(file.name));
}

/** Validate a picked/dropped/pasted file against the accepted formats and size. */
export function validateFile(config: AgentConfig, file: File, caps?: MediaCapabilities): string | null {
  if (isImageFile(file)) {
    if (!caps?.visionEnabled) {
      return `“${file.name}” is an image — this assistant can’t accept images.`;
    }
    const limit = caps.visionMaxMb ?? DEFAULT_IMAGE_MAX_SIZE_MB;
    if (file.size > limit * 1024 * 1024) {
      return `“${file.name}” is too large (max ${limit} MB).`;
    }
    return null;
  }

  const extensions = textExtensions(config);
  if (!fileUploadEnabled(config)) {
    return `“${file.name}” can’t be attached — file upload is disabled for this assistant.`;
  }
  if (!extensions.includes(extensionOf(file.name))) {
    return `“${file.name}” isn’t a supported file. Allowed: ${extensions.join(", ")}.`;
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
