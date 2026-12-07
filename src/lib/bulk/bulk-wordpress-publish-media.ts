/**
 * Featured image media handling for bulk WordPress publish rows.
 * Prepare local/maps payloads first; upload only after the post exists.
 */

import type { WordPressSite } from '@/components/integrations/types';
import type { CSVRow } from '@/lib/bulk/bulk-csv-parser';
import type { BulkProcessingOptions } from '@/lib/bulk/bulk-auto-generate-types';
import type { BulkGeneratedFile } from '@/lib/bulk-file-manager';
import { uploadDirectFeaturedMedia } from '@/lib/bulk/blog-import-direct-extras';
import {
  fetchGoogleMapsImageForEntityWithFallback,
  peekGoogleMapsImageCache,
} from '@/lib/content-generation/google-maps-image-api';
import { uploadWordPressMedia } from '@/lib/wordpress-api';
import {
  getSapMapsMediaId,
  sapMapsImageFileName,
  setSapMapsMediaId,
} from '@/lib/bulk/sap-maps-media-bank';


export async function resolveInitialBulkFeaturedImage(args: {
  options: BulkProcessingOptions;
  rowIndex: number;
  sitesToPost: Array<{ site: WordPressSite; sitemapType: 'post' | 'entity' }>;
  useGoogleMaps: boolean;
  entityForImage?: string;
  enrichedRow: CSVRow;
  blueprintResult: { title?: string };
  bulkPrimaryKw: string;
  generatedFiles: BulkGeneratedFile[];
  useAiImagePath: boolean;
}): Promise<{
  featuredImageId: number | undefined;
  featuredImageLink: string | null;
  directFeaturedPayload: { imageBase64: string; filename: string } | undefined;
  imageFile: { fileName: string; content: string } | undefined;
}> {
  const { options, useGoogleMaps, entityForImage, generatedFiles } = args;
  void args.rowIndex;
  void args.sitesToPost;
  void args.enrichedRow;
  void args.blueprintResult;
  void args.bulkPrimaryKw;
  void args.useAiImagePath;

  const featuredImageLink: string | null = null;
  let directFeaturedPayload: { imageBase64: string; filename: string } | undefined;
  let imageFile: { fileName: string; content: string } | undefined;

  if (useGoogleMaps && entityForImage) {
    if (options.googleMapsImagePromise) {
      await options.googleMapsImagePromise;
    }
    const mapsPayload =
      peekGoogleMapsImageCache(entityForImage) ??
      (await fetchGoogleMapsImageForEntityWithFallback(
        entityForImage,
        options.googleMapsImageSerpLocation,
      ));
    if (mapsPayload?.imageBase64?.trim()) {
      const extension = mapsPayload.mimeType === "image/jpeg" ? "jpg" : "png";
      directFeaturedPayload = {
        imageBase64: mapsPayload.imageBase64,
        filename: sapMapsImageFileName(entityForImage, extension),
      };
    }
  } else {
    const aiImageFile = generatedFiles.find(
      (f) =>
        f.fileName.endsWith('.png') ||
        f.fileName.endsWith('.jpg') ||
        f.fileName.endsWith('.jpeg'),
    );
    if (aiImageFile?.content) {
      imageFile = { fileName: aiImageFile.fileName, content: aiImageFile.content };
    }
  }

  // Never upload here. Post create owns the permalink slug first; media attaches after.
  return {
    featuredImageId: undefined,
    featuredImageLink,
    directFeaturedPayload,
    imageFile,
  };
}

export async function resolveBulkSiteFeaturedImage(args: {
  options: BulkProcessingOptions;
  site: WordPressSite;
  siteIndex: number;
  useGoogleMaps: boolean;
  entityForImage?: string;
  featuredImageId: number | undefined;
  featuredImageLink: string | null;
  directFeaturedPayload: { imageBase64: string; filename: string } | undefined;
  imageFile: { fileName: string; content: string } | undefined;
  enrichedRow: CSVRow;
  blueprintResult: { title?: string };
  bulkPrimaryKw: string;
}): Promise<{ siteFeaturedImageId: number | undefined; featuredImageLink: string | null }> {
  const {
    options,
    site,
    useGoogleMaps,
    entityForImage,
    featuredImageId,
    directFeaturedPayload,
    imageFile,
    enrichedRow,
    blueprintResult,
    bulkPrimaryKw,
  } = args;
  void args.siteIndex;
  let { featuredImageLink } = args;
  let siteFeaturedImageId = featuredImageId;

  if (siteFeaturedImageId != null) {
    return { siteFeaturedImageId, featuredImageLink };
  }

  if (useGoogleMaps && entityForImage) {
    const bank = options.sapMapsMediaBank;
    siteFeaturedImageId = bank ? getSapMapsMediaId(bank, site.id, entityForImage) : undefined;
    if (siteFeaturedImageId == null) {
      let payload = directFeaturedPayload;
      if (!payload) {
        const mapsPayload =
          peekGoogleMapsImageCache(entityForImage) ??
          (await fetchGoogleMapsImageForEntityWithFallback(
            entityForImage,
            options.googleMapsImageSerpLocation,
          ));
        if (mapsPayload?.imageBase64?.trim()) {
          const extension = mapsPayload.mimeType === "image/jpeg" ? "jpg" : "png";
          payload = {
            imageBase64: mapsPayload.imageBase64,
            filename: sapMapsImageFileName(entityForImage, extension),
          };
        }
      }
      if (payload) {
        const uploaded = await uploadDirectFeaturedMedia({
          site,
          imageBase64: payload.imageBase64,
          filename: payload.filename,
          title: enrichedRow.title || blueprintResult.title || entityForImage,
          keyword: bulkPrimaryKw || entityForImage,
        });
        siteFeaturedImageId = uploaded.mediaId;
        if (!featuredImageLink) featuredImageLink = uploaded.url;
        if (bank) {
          setSapMapsMediaId(bank, site.id, entityForImage, siteFeaturedImageId);
        }
      }
    }
  } else if (imageFile?.content) {
    let imageBase64 = imageFile.content;
    if (imageBase64.startsWith('data:')) {
      imageBase64 = imageBase64.split(',')[1];
    }
    const mediaTitle = enrichedRow.title || blueprintResult.title;
    const mediaResult = await uploadWordPressMedia(
      site.siteUrl,
      site.username,
      site.appPassword,
      imageBase64,
      imageFile.fileName,
      mediaTitle,
      undefined,
    );
    if (!mediaResult.success || !mediaResult.mediaId) {
      throw new Error(mediaResult.error || 'WordPress media upload failed');
    }
    siteFeaturedImageId = mediaResult.mediaId;
  }

  return { siteFeaturedImageId, featuredImageLink };
}

export async function ensureBulkSiteFeaturedImageFromMaps(args: {
  options: BulkProcessingOptions;
  site: WordPressSite;
  useGoogleMaps: boolean;
  entityForImage?: string;
  siteFeaturedImageId: number | undefined;
  featuredImageLink: string | null;
  enrichedRow: CSVRow;
  blueprintResult: { title?: string };
  bulkPrimaryKw: string;
}): Promise<{ siteFeaturedImageId: number | undefined; featuredImageLink: string | null }> {
  const { options, site, useGoogleMaps, entityForImage, enrichedRow, blueprintResult, bulkPrimaryKw } = args;
  let { siteFeaturedImageId, featuredImageLink } = args;
  if (useGoogleMaps && entityForImage && !siteFeaturedImageId) {
    const mapsPayload = await fetchGoogleMapsImageForEntityWithFallback(
      entityForImage,
      options.googleMapsImageSerpLocation,
    );
    if (mapsPayload?.imageBase64?.trim()) {
      const extension = mapsPayload.mimeType === "image/jpeg" ? "jpg" : "png";
      const uploaded = await uploadDirectFeaturedMedia({
        site,
        imageBase64: mapsPayload.imageBase64,
        filename: sapMapsImageFileName(entityForImage, extension),
        title: enrichedRow.title || blueprintResult.title || entityForImage,
        keyword: bulkPrimaryKw || entityForImage,
      });
      siteFeaturedImageId = uploaded.mediaId;
      featuredImageLink = uploaded.url ?? featuredImageLink;
      if (options.sapMapsMediaBank) {
        setSapMapsMediaId(options.sapMapsMediaBank, site.id, entityForImage, siteFeaturedImageId);
      }
    }
  }
  return { siteFeaturedImageId, featuredImageLink };
}
