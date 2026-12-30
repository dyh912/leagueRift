export function numericGameVersion(version?: string): string | undefined {
  return version?.match(/^\d+(?:\.\d+){1,4}(?=$|\+branch\.)/)?.[0];
}

export function cdragonPatch(version?: string): string {
  return numericGameVersion(version)?.split(".").slice(0, 2).join(".") ?? "latest";
}
