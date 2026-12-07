import { useEffect, useRef } from "react";

export interface Photo {
  base: string;
  title: string;
  j: number;
}

/** Full-screen photo viewer: start and finish positions, swipe or arrow keys to switch. */
export function Lightbox({ photo, setPhoto }: { photo: Photo | null; setPhoto: (p: Photo | null) => void }) {
  const close = useRef<HTMLButtonElement>(null);
  const tx = useRef<number | null>(null);
  const open = photo != null;

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    close.current?.focus();
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    if (!photo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key == "Escape") setPhoto(null);
      if (e.key == "ArrowRight" || e.key == "ArrowLeft") setPhoto({ ...photo, j: photo.j ? 0 : 1 });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [photo, setPhoto]);

  const flip = () => photo && setPhoto({ ...photo, j: photo.j ? 0 : 1 });

  return (
    <div
      className="lb"
      id="lb"
      hidden={!open}
      role="dialog"
      aria-modal="true"
      aria-labelledby="lbt"
      onClick={e => {
        const t = e.target as HTMLElement;
        if (t.id == "lbx" || t === e.currentTarget || t.id == "lbimg") setPhoto(null);
      }}
      onTouchStart={e => {
        tx.current = e.touches[0].clientX;
      }}
      onTouchEnd={e => {
        if (tx.current == null) return;
        const dx = e.changedTouches[0].clientX - tx.current;
        if (Math.abs(dx) > 40) flip();
        tx.current = null;
      }}
    >
      <div className="lbtop">
        <h2 id="lbt">{photo?.title}</h2>
        <button type="button" className="lbx" id="lbx" aria-label="Close" ref={close}>
          &times;
        </button>
      </div>
      <div className="lbimg" id="lbimg">
        <img
          id="lbi"
          src={photo ? `${photo.base}_${photo.j}.jpg` : undefined}
          alt={photo ? `${photo.title}, ${photo.j ? "finish" : "start"} position` : ""}
        />
      </div>
      <div className="lbnav">
        {[0, 1].map(j => (
          <button
            type="button"
            key={j}
            data-j={j}
            aria-pressed={photo ? photo.j === j : false}
            onClick={() => photo && setPhoto({ ...photo, j })}
          >
            {j ? "Finish" : "Start"}
          </button>
        ))}
      </div>
      <p className="lbhint">Swipe to switch between start and finish. Turn your phone sideways for a bigger view.</p>
    </div>
  );
}
