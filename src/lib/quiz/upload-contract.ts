// Upload contract on the client: the accepted upload extensions (the step labels are
// src/lib/concepts/concept-contract.ts › conceptUploadSteps).

// ---- Upload intake -----------------------------------------------------------
// Extensions the pipeline can parse (mirrors the file input's `accept`). The
// picker enforces this natively, but drag-and-drop bypasses it — so drops are
// checked against the same list.
const UPLOAD_EXTENSIONS = [".pdf", ".docx", ".xlsx", ".csv", ".txt"];
export const isSupportedUpload = (name: string) => {
  const lower = name.toLowerCase();
  return UPLOAD_EXTENSIONS.some((ext) => lower.endsWith(ext));
};
