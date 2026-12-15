import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { OptSectionVideoNodeView } from "@/components/overview/studio/OptSectionVideoNodeView";

const DEFAULT_VIDEO_STYLE =
  "max-height:540px;width:auto;max-width:100%;margin:0 auto;display:block;";

function readVideoAttrs(video: HTMLElement): {
  src: string | null;
  preload: string;
  style: string | null;
  class: string | null;
} {
  return {
    src: video.getAttribute("src"),
    preload: video.getAttribute("preload") || "metadata",
    style: video.getAttribute("style") || DEFAULT_VIDEO_STYLE,
    class: video.getAttribute("class"),
  };
}

/**
 * TipTap node for WordPress `wp-block-video` / bare `<video src>` so the Video
 * wand markup is not stripped on setContent (Image exists; Video did not).
 * Node view adds a block chrome with a remove (X) control.
 */
export const OptSectionVideo = Node.create({
  name: "optSectionVideo",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: null },
      preload: { default: "metadata" },
      style: { default: DEFAULT_VIDEO_STYLE },
      class: { default: null },
      caption: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: "figure.wp-block-video",
        getAttrs: (el) => {
          if (!(el instanceof HTMLElement)) return false;
          const video = el.querySelector("video");
          if (!video) return false;
          const cap = el.querySelector("figcaption");
          return {
            ...readVideoAttrs(video),
            caption: cap?.textContent?.trim() || null,
          };
        },
      },
      {
        tag: "figure.opt-section-media-block, figure.opt-section-video-block",
        getAttrs: (el) => {
          if (!(el instanceof HTMLElement)) return false;
          const video = el.querySelector("video");
          if (!video) return false;
          const cap = el.querySelector("figcaption");
          return {
            ...readVideoAttrs(video),
            caption: cap?.textContent?.trim() || null,
          };
        },
      },
      {
        tag: "video[src]",
        getAttrs: (el) => {
          if (!(el instanceof HTMLElement)) return false;
          return {
            ...readVideoAttrs(el),
            caption: null,
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const { caption, class: className, ...rest } = HTMLAttributes as {
      caption?: string | null;
      class?: string | null;
      src?: string | null;
      preload?: string;
      style?: string | null;
    };
    const videoAttrs = mergeAttributes(
      {
        controls: "",
        preload: rest.preload || "metadata",
        style: rest.style || DEFAULT_VIDEO_STYLE,
        src: rest.src,
      },
      className ? { class: className } : {},
    );
    const videoNode: [string, Record<string, unknown>] = ["video", videoAttrs];
    if (caption && String(caption).trim()) {
      return [
        "figure",
        { class: "wp-block-video" },
        videoNode,
        ["figcaption", { class: "wp-element-caption" }, String(caption).trim()],
      ];
    }
    return ["figure", { class: "wp-block-video" }, videoNode];
  },

  addNodeView() {
    return ReactNodeViewRenderer(OptSectionVideoNodeView);
  },
});
