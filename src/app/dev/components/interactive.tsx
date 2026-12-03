"use client";

import { useState } from "react";
import { AppNavigation, Button, ConfirmButton, Dialog, Snackbar } from "@/components/m3";
import { PhotoEditor } from "@/components/photo-editor";

/** The gallery's interactive pieces: they need client state, so they live apart. */
export function Interactive() {
  const [dialog, setDialog] = useState(false);
  const [snack, setSnack] = useState(false);
  const [nav, setNav] = useState(false);
  const [photo, setPhoto] = useState<ImageBitmap | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Button variant="tonal" onClick={() => setDialog(true)}>
          Open dialog
        </Button>
        <Button variant="tonal" onClick={() => setSnack(true)}>
          Show snackbar
        </Button>
        <Button variant="tonal" icon="photo_camera" onClick={async () => setPhoto(await samplePicture())}>
          Crop a picture
        </Button>
        <form action={() => setSnack(true)}>
          <ConfirmButton
            title="Remove this template?"
            description="Its 14 future shifts are deleted; the 3 with signups stay and are marked cancelled."
            confirmLabel="Remove"
            icon="delete"
          >
            Remove template
          </ConfirmButton>
        </form>
        <Button variant="outlined" onClick={() => setNav((v) => !v)} aria-pressed={nav}>
          {nav ? "Hide" : "Show"} app navigation
        </Button>
      </div>
      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Drop Tuesday evening?"
        actions={
          <>
            <Button variant="text" onClick={() => setDialog(false)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={() => setDialog(false)}>
              Drop shift
            </Button>
          </>
        }
      >
        You are one of 2 mentors on this shift. Dropping leaves it short, and planners are told at once.
      </Dialog>
      {photo && <PhotoEditor image={photo} onCancel={() => setPhoto(null)} onSave={() => setPhoto(null)} />}
      <Snackbar
        open={snack}
        onClose={() => setSnack(false)}
        message="Signed up for Tue, Feb 2 · Weekday evening"
        action={{ label: "Undo", onClick: () => {} }}
      />
      {nav && (
        <AppNavigation
          destinations={[
            { href: "/dev/components", label: "Home", icon: "home" },
            { href: "/my-shifts", label: "My shifts", icon: "event_available" },
            { href: "/calendar", label: "Calendar", icon: "calendar_month" },
            { href: "/coverage", label: "Coverage", icon: "groups" },
            { href: "/planner", label: "Planner", icon: "tune", badge: 4 },
            { href: "/meals", label: "Meals", icon: "restaurant", more: true },
            { href: "/admin", label: "Admin", icon: "admin_panel_settings", more: true },
          ]}
        />
      )}
    </div>
  );
}

/** A made-up 800 × 500 picture for the photo editor: bands and a circle, so moves and turns show. */
async function samplePicture(): Promise<ImageBitmap> {
  const c = document.createElement("canvas");
  c.width = 800;
  c.height = 500;
  const ctx = c.getContext("2d")!;
  const css = getComputedStyle(document.documentElement);
  const role = (name: string) => css.getPropertyValue(`--md-sys-color-${name}`).trim();
  ["primary-container", "secondary-container", "tertiary-container", "surface-container-highest"].forEach((r, i) => {
    ctx.fillStyle = role(r);
    ctx.fillRect(0, i * 125, 800, 125);
  });
  ctx.fillStyle = role("primary");
  ctx.beginPath();
  ctx.arc(400, 250, 120, 0, Math.PI * 2);
  ctx.fill();
  return createImageBitmap(c);
}
