import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCount } from "../lib/build-count.mjs";
import { fixContactLinks, buildNapProfile, toE164Tel } from "../lib/scan-contact-links.mjs";
import { validatePlan } from "../lib/validate-plan.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

function runNode(script: string, args: string[]) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    encoding: "utf8",
  });
  return {
    status: result.status ?? 1,
    stdout: String(result.stdout ?? ""),
    stderr: String(result.stderr ?? ""),
  };
}

const nap = {
  locations: [
    { phone: "(780) 484-2390", email: "hello@blindmagic.com", city: "Edmonton" },
    { phone: "(780) 464-2366", email: "", city: "Sherwood Park" },
  ],
};

describe("nap-contact-link-check scripts", () => {
  it("count --help prints usage", () => {
    const result = runNode("skills/nap-contact-link-check/scripts/count.mjs", ["--help"]);
    expect(result.status).toBe(0);
    expect(result.stderr + result.stdout).toContain("Usage:");
    expect(result.stderr + result.stdout).toContain("Exit codes:");
  });

  it("count without --posts exits 2", () => {
    const result = runNode("skills/nap-contact-link-check/scripts/count.mjs", []);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--posts is required");
  });

  it("toE164Tel normalizes 10-digit phones", () => {
    expect(toE164Tel("7804842390")).toBe("tel:+17804842390");
    expect(toE164Tel("tel:7804842390")).toBe("tel:+17804842390");
    expect(toE164Tel("(780) 484-2390")).toBe("tel:+17804842390");
  });

  it("fixes bad tel href and bare phone/email", () => {
    const profile = buildNapProfile(nap);
    const html =
      '<p>Call <a href="tel:7804842390">780-484-2390</a> or (780) 464-2366 or hello@blindmagic.com</p>';
    const { html: out, issues } = fixContactLinks(html, profile);
    expect(out).toContain('href="tel:+17804842390"');
    expect(out).toContain('<a href="tel:+17804642366">');
    expect(out).toContain('<a href="mailto:hello@blindmagic.com">hello@blindmagic.com</a>');
    expect(issues.some((i) => i.type === "bad_tel_href")).toBe(true);
    expect(issues.some((i) => i.type === "bare_phone")).toBe(true);
    expect(issues.some((i) => i.type === "bare_email")).toBe(true);
  });

  it("does not wrap non-profile phones", () => {
    const profile = buildNapProfile(nap);
    const { html, issues } = fixContactLinks("<p>Call (555) 123-4567</p>", profile);
    expect(html).toBe("<p>Call (555) 123-4567</p>");
    expect(issues).toHaveLength(0);
  });

  it("buildCount reports goalMet when clean", () => {
    const count = buildCount(
      {
        siteId: "wp-1",
        posts: [
          {
            id: 1,
            status: "publish",
            type: "post",
            url: "https://example.com/blog/a/",
            content: '<p><a href="tel:+17804842390">(780) 484-2390</a></p>',
          },
        ],
      },
      nap,
    );
    expect(count.goalMet).toBe(true);
    expect(count.issueCount).toBe(0);
  });

  it("buildCount includes pages and public CPTs", () => {
    const count = buildCount(
      {
        siteId: "wp-1",
        posts: [
          {
            id: 2,
            status: "publish",
            type: "page",
            url: "https://example.com/contact/",
            content: "<p>Call (780) 484-2390</p>",
          },
          {
            id: 3,
            status: "publish",
            type: "service-area",
            url: "https://example.com/service-area/edmonton/",
            content: '<p><a href="tel:7804842390">780-484-2390</a></p>',
          },
          {
            id: 4,
            status: "publish",
            type: "attachment",
            url: "https://example.com/file.pdf",
            content: "<p>Call (780) 484-2390</p>",
          },
        ],
      },
      nap,
    );
    expect(count.postCount).toBe(2);
    expect(count.issueCount).toBeGreaterThan(0);
    expect(count.goalMet).toBe(false);
  });

  it("validatePlan accepts a good plan and rejects bad want", () => {
    const good = validatePlan({
      siteId: "wp-1",
      fixes: [
        {
          postId: 10,
          url: "https://example.com/blog/a/",
          issues: [{ type: "bad_tel_href", found: "tel:7804842390", want: "tel:+17804842390" }],
        },
      ],
    });
    expect(good.ok).toBe(true);

    const bad = validatePlan({
      siteId: "wp-1",
      fixes: [
        {
          postId: 10,
          url: "https://example.com/blog/a/",
          issues: [{ type: "bad_tel_href", found: "tel:7804842390", want: "tel:7804842390" }],
        },
      ],
    });
    expect(bad.ok).toBe(false);
  });
});
