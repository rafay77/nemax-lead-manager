const TINTS = ["#e8efff", "#fdeee2", "#fbe8fb", "#e9f8ee", "#efeafe", "#f1f2f4"];

export function Avatar({ name, size = 34 }: { name: string; size?: number }) {
  const initials = name.replace(/[^A-Za-z ]/g, "").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "#";
  const tint = TINTS[name.length % TINTS.length];
  return (
    <span className="av" style={{ width: size, height: size, background: tint, fontSize: size * 0.36 }}>
      {initials}
    </span>
  );
}
