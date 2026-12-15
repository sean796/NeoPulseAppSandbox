import type { ReactNodeViewProps } from "@tiptap/react";
import { cn } from "@/lib/utils";
import { OptSectionMediaBlockChrome } from "@/components/overview/studio/OptSectionMediaBlockChrome";

/** Paper video block with shared remove chrome. */
export function OptSectionVideoNodeView({
  node,
  deleteNode,
  selected,
}: ReactNodeViewProps) {
  const src = typeof node.attrs.src === "string" ? node.attrs.src : "";
  const caption =
    typeof node.attrs.caption === "string" && node.attrs.caption.trim()
      ? node.attrs.caption.trim()
      : "";
  const className =
    typeof node.attrs.class === "string" && node.attrs.class.trim()
      ? node.attrs.class
      : undefined;
  const preload =
    typeof node.attrs.preload === "string" && node.attrs.preload.trim()
      ? node.attrs.preload
      : "metadata";

  return (
    <OptSectionMediaBlockChrome
      selected={selected}
      removeLabel="Remove video"
      onRemove={deleteNode}
      className="opt-section-video-block"
    >
      {src ? (
        <video
          controls
          preload={preload}
          src={src}
          className={cn("opt-section-media-block__player", className)}
        />
      ) : null}
      {caption ? (
        <figcaption className="wp-element-caption mt-1 text-center text-base text-zinc-600">
          {caption}
        </figcaption>
      ) : null}
    </OptSectionMediaBlockChrome>
  );
}
