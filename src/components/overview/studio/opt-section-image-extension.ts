import Image from "@tiptap/extension-image";
import { mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { OptSectionImageNodeView } from "@/components/overview/studio/OptSectionImageNodeView";

function readImgAttrs(img: HTMLElement): {
  src: string | null;
  alt: string | null;
  title: string | null;
  class: string | null;
  width: string | null;
  height: string | null;
} {
  return {
    src: img.getAttribute("src"),
    alt: img.getAttribute("alt"),
    title: img.getAttribute("title"),
    class: img.getAttribute("class"),
    width: img.getAttribute("width"),
    height: img.getAttribute("height"),
  };
}

/**
 * TipTap image with WP figure/caption round-trip and paper remove (X) chrome.
 */
export const OptSectionImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      class: { default: null },
      caption: { default: null },
    };
  },

  parseHTML() {
    const allowBase64 = this.options.allowBase64;
    return [
      {
        tag: "figure.wp-block-image",
        getAttrs: (el) => {
          if (!(el instanceof HTMLElement)) return false;
          const img = el.querySelector("img");
          if (!img) return false;
          const src = img.getAttribute("src") || "";
          if (!allowBase64 && src.startsWith("data:")) return false;
          const cap = el.querySelector("figcaption");
          return {
            ...readImgAttrs(img),
            caption: cap?.textContent?.trim() || null,
          };
        },
      },
      {
        tag: "figure.opt-section-media-block",
        getAttrs: (el) => {
          if (!(el instanceof HTMLElement)) return false;
          const img = el.querySelector("img");
          if (!img) return false;
          const src = img.getAttribute("src") || "";
          if (!allowBase64 && src.startsWith("data:")) return false;
          const cap = el.querySelector("figcaption");
          return {
            ...readImgAttrs(img),
            caption: cap?.textContent?.trim() || null,
          };
        },
      },
      {
        tag: allowBase64 ? "img[src]" : 'img[src]:not([src^="data:"])',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const { caption, ...imgAttrs } = HTMLAttributes as Record<string, unknown> & {
      caption?: string | null;
    };
    const img = [
      "img",
      mergeAttributes(this.options.HTMLAttributes, imgAttrs),
    ] as const;
    if (caption && String(caption).trim()) {
      return [
        "figure",
        { class: "wp-block-image size-large" },
        img,
        ["figcaption", { class: "wp-element-caption" }, String(caption).trim()],
      ];
    }
    return ["figure", { class: "wp-block-image size-large" }, img];
  },

  addNodeView() {
    return ReactNodeViewRenderer(OptSectionImageNodeView);
  },
});
