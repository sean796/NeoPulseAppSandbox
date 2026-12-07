import { logger } from "@/lib/logger";

/** Console-visible bulk post-generation tracer. */
export function logBulkRunStep(message: string, detail?: Record<string, unknown>): void {
  if (detail && Object.keys(detail).length > 0) {
    logger.info(`[Bulk] ${message}`, detail);
  } else {
    logger.info(`[Bulk] ${message}`);
  }
}
