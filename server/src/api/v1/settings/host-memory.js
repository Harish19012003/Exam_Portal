import os from 'node:os';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const CACHE_MS = 10_000;

let cached = null;
let cachedAt = 0;

/** Linux: MemAvailable counts page cache the kernel can reclaim, unlike os.freemem(). */
const readLinuxAvailable = async () => {
  const raw = await readFile('/proc/meminfo', 'utf8');
  const match = raw.match(/^MemAvailable:\s+(\d+)\s+kB/m);
  return match ? Number(match[1]) * 1024 : null;
};

/** macOS: free + inactive + speculative + purgeable pages ≈ Activity Monitor's available memory. */
const readDarwinAvailable = async () => {
  const { stdout } = await execFileAsync('vm_stat', { timeout: 2000 });
  const pageSize = Number(stdout.match(/page size of (\d+) bytes/)?.[1]) || 4096;
  const pages = (label) => Number(stdout.match(new RegExp(`${label}:\\s+(\\d+)`))?.[1]) || 0;
  const available =
    pages('Pages free') + pages('Pages inactive') + pages('Pages speculative') + pages('Pages purgeable');
  return available > 0 ? available * pageSize : null;
};

/**
 * Host memory where "available" includes reclaimable cache, so a healthy machine
 * does not report ~99% used. Falls back to os.freemem() on other platforms.
 */
export const getHostMemory = async () => {
  if (cached && Date.now() - cachedAt < CACHE_MS) return cached;

  const totalBytes = os.totalmem();
  let availableBytes = null;
  let source = 'freemem';
  try {
    if (process.platform === 'linux') {
      availableBytes = await readLinuxAvailable();
      if (availableBytes != null) source = 'meminfo';
    } else if (process.platform === 'darwin') {
      availableBytes = await readDarwinAvailable();
      if (availableBytes != null) source = 'vm_stat';
    }
  } catch {
    availableBytes = null;
  }
  if (availableBytes == null) {
    availableBytes = os.freemem();
    source = 'freemem';
  }

  availableBytes = Math.min(totalBytes, Math.max(0, availableBytes));
  const usedBytes = Math.max(0, totalBytes - availableBytes);
  cached = {
    totalBytes,
    availableBytes,
    usedBytes,
    usedPct: totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(1)) : 0,
    source,
  };
  cachedAt = Date.now();
  return cached;
};
