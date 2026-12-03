import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

test("Root layout is separated from public navigation and footer", () => {
  const rootLayout = fs.readFileSync(
    path.join(root, "src/app/layout.js"),
    "utf8"
  );
  const publicLayout = fs.readFileSync(
    path.join(root, "src/app/(public)/layout.js"),
    "utf8"
  );
  const adminLayout = fs.readFileSync(
    path.join(root, "src/app/admin/layout.js"),
    "utf8"
  );

  assert.doesNotMatch(rootLayout, /AnnouncementBanner/);
  assert.doesNotMatch(rootLayout, /Navbar/);
  assert.doesNotMatch(rootLayout, /FooterServer/);
  assert.doesNotMatch(rootLayout, /FloatingWhatsApp/);
  assert.match(rootLayout, /SiteSettingsProvider/);
  assert.match(rootLayout, /MotionProvider/);

  assert.match(publicLayout, /AnnouncementBanner/);
  assert.match(publicLayout, /Navbar/);
  assert.match(publicLayout, /FooterServer/);
  assert.match(publicLayout, /FloatingWhatsApp/);

  assert.match(adminLayout, /requireAdminSessionFromCookies/);
  assert.match(adminLayout, /AdminShell/);
  assert.match(adminLayout, /index:\s*false/);
});

test("AdminShell implements accessible overlay mobile drawer and preserves desktop sidebar", () => {
  const shell = fs.readFileSync(
    path.join(root, "src/components/AdminShell.js"),
    "utf8"
  );

  assert.match(shell, /role="dialog"/);
  assert.match(shell, /aria-modal="true"/);
  assert.match(shell, /aria-expanded=\{drawerOpen\}/);
  assert.match(shell, /aria-controls="admin-mobile-drawer"/);
  assert.match(shell, /Close navigation menu/);
  assert.match(shell, /event\.key === "Escape"/);
  assert.match(shell, /document\.body\.style\.overflow = "hidden"/);
  assert.match(shell, /fixed inset-0 z-40/);
  assert.match(shell, /fixed inset-y-0 left-0 z-50/);
  assert.match(shell, /lg:flex/);

  for (const label of [
    "Overview",
    "Products",
    "Enquiries",
    "Workshops",
    "Instagram",
    "Settings",
    "View Website",
    "Sign Out",
  ]) {
    assert.ok(shell.includes(label), `AdminShell must include ${label}`);
  }
});

test("AdminOverviewClient uses business-friendly metric descriptions without table/bucket names", () => {
  const overview = fs.readFileSync(
    path.join(root, "src/components/AdminOverviewClient.js"),
    "utf8"
  );

  for (const expected of [
    "Products managed in your catalogue",
    "Product images uploaded",
    "Files in your media library",
    "Customer enquiries received",
    "Workshops managed",
  ]) {
    assert.ok(overview.includes(expected), `Expected description: ${expected}`);
  }

  for (const forbidden of [
    "Rows in product_images table",
    "Stored in motherwood_media",
    "Rows in enquiries table",
    "Rows in workshops table",
    "Live count from products table",
  ]) {
    assert.ok(
      !overview.includes(forbidden),
      `Forbidden technical description still present: ${forbidden}`
    );
  }
});

test("AdminProductsClient renders responsive mobile cards and desktop table", () => {
  const products = fs.readFileSync(
    path.join(root, "src/components/AdminProductsClient.js"),
    "utf8"
  );

  assert.match(products, /className="grid gap-4 md:hidden"/);
  assert.match(products, /className="hidden overflow-x-auto rounded-2xl border border-\[#E6DDD0\] bg-white md:block"/);
  assert.match(products, /wrap-break-word/);
});

