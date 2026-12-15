/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { OptSectionImage } from "../opt-section-image-extension";

describe("OptSectionImage", () => {
  it("keeps wp-block-image markup and caption instead of stripping them", () => {
    const html =
      '<figure class="wp-block-image size-large"><img src="https://example.com/shade.jpg" alt="Shade" class="wp-image-9"/><figcaption class="wp-element-caption">Designer Screen - Stairway</figcaption></figure><p>After image.</p>';
    const editor = new Editor({
      extensions: [
        StarterKit.configure({ heading: { levels: [2, 3] } }),
        OptSectionImage.configure({ inline: false, allowBase64: true }),
      ],
      content: html,
    });
    const out = editor.getHTML();
    editor.destroy();
    expect(out).toContain('src="https://example.com/shade.jpg"');
    expect(out).toContain("wp-block-image");
    expect(out).toContain("Designer Screen - Stairway");
    expect(out).toContain("After image.");
  });
});
