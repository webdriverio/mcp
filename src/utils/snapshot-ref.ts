const SNAPSHOT_REF = /^e\d+$/;

export function isSnapshotRef(selector: unknown): boolean {
  return typeof selector === 'string' && SNAPSHOT_REF.test(selector);
}
