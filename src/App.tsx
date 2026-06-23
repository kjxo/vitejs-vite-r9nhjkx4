import { useState, useEffect, useRef, useCallback } from "react";

// ─── CONFIG — fill these in after Supabase setup ─────────────────────────────
const SUPABASE_URL = "https://tpuxirfgimjvsszuodnr.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_g9mqooBRN0nji1SaWC31yg_3spo8lKu";
const APP_PIN = "0602"; // Change this to your chosen PIN
// ─────────────────────────────────────────────────────────────────────────────

const MAX_BOXES = 12;
const PIN_STORAGE_KEY = "box-app-authed";

const BOX_COLORS = [
  "#E07A5F","#3D405B","#81B29A","#F2CC8F",
  "#6B8CBA","#C17D82","#5B8C6B","#B07D3A",
  "#7C5C8A","#4A7C7E","#C4603A","#5C6B8A"
];

const TAG_COLORS = [
  { bg: "#FDE68A", text: "#92400E" },
  { bg: "#BFDBFE", text: "#1E40AF" },
  { bg: "#BBF7D0", text: "#166534" },
  { bg: "#FECACA", text: "#991B1B" },
  { bg: "#E9D5FF", text: "#6B21A8" },
  { bg: "#FED7AA", text: "#9A3412" },
  { bg: "#D1FAE5", text: "#065F46" },
  { bg: "#F9A8D4", text: "#9D174D" },
];

// ─── Types ────────────────────────────────────────────────────────────────────
type TagColor = { bg: string; text: string };

type Item = {
  id: number | string;
  name: string;
  tags?: string[];
  image?: string | null;
};

type BoxData = {
  label: string;
  items: Item[];
};

type BoxRow = {
  box_id: number;
  data: BoxData;
};

type SearchResult = { boxId: number; boxLabel: string; item: Item };

// ─────────────────────────────────────────────────────────────────────────────

function tagColorFor(tag: string): TagColor {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) hash = tag.charCodeAt(i) + ((hash << 5) - hash);
  return TAG_COLORS[Math.abs(hash) % TAG_COLORS.length];
}

function getBoxParam(): number | null {
  const params = new URLSearchParams(window.location.search);
  const box = params.get("box");
  if (box) { const n = parseInt(box); if (n >= 1 && n <= MAX_BOXES) return n; }
  return null;
}

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(new Error("Read failed"));
    r.readAsDataURL(file);
  });
}

// ─── Supabase helpers ─────────────────────────────────────────────────────────
const isConfigured = (SUPABASE_URL as string) !== "YOUR_SUPABASE_URL";

async function sbFetch(path: string, options: RequestInit = {}): Promise<unknown> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
    ...options,
    headers: {
      "apikey": SUPABASE_ANON_KEY,
      "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
      "Prefer": "return=representation",
      ...(options.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function loadBox(boxId: number): Promise<BoxData> {
  if (!isConfigured) return { label: `Box ${boxId}`, items: [] };
  try {
    const rows = await sbFetch(`/boxes?box_id=eq.${boxId}&select=*`) as BoxRow[] | null;
    if (rows && rows.length > 0) return rows[0].data;
  } catch (e) { console.error("Load error", e); }
  return { label: `Box ${boxId}`, items: [] };
}

async function saveBox(boxId: number, data: BoxData): Promise<void> {
  if (!isConfigured) return;
  try {
    await sbFetch(`/boxes`, {
      method: "POST",
      headers: { "Prefer": "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ box_id: boxId, data }),
    });
  } catch (e) { console.error("Save error", e); }
}

async function loadAllBoxes(): Promise<BoxData[]> {
  if (!isConfigured) {
    return Array.from({ length: MAX_BOXES }, (_, i) => ({ label: `Box ${i+1}`, items: [] }));
  }
  try {
    const rows = await sbFetch(`/boxes?select=box_id,data&order=box_id.asc`) as BoxRow[] | null;
    const map: Record<number, BoxData> = {};
    (rows || []).forEach(r => { map[r.box_id] = r.data; });
    return Array.from({ length: MAX_BOXES }, (_, i) => map[i+1] || { label: `Box ${i+1}`, items: [] });
  } catch (e) {
    console.error("Load all error", e);
    return Array.from({ length: MAX_BOXES }, (_, i) => ({ label: `Box ${i+1}`, items: [] }));
  }
}

// ─── PIN Screen ───────────────────────────────────────────────────────────────
type PinScreenProps = { onUnlock: () => void };

function PinScreen({ onUnlock }: PinScreenProps) {
  const [digits, setDigits] = useState("");
  const [shake, setShake] = useState(false);
  const [error, setError] = useState(false);

  const press = (d: string) => {
    if (digits.length >= 4) return;
    const next = digits + d;
    setDigits(next);
    if (next.length === 4) {
      if (next === APP_PIN) {
        sessionStorage.setItem(PIN_STORAGE_KEY, "1");
        setTimeout(() => onUnlock(), 150);
      } else {
        setShake(true);
        setError(true);
        setTimeout(() => { setDigits(""); setShake(false); setError(false); }, 700);
      }
    }
  };

  const del = () => setDigits(d => d.slice(0, -1));

  const dots = Array.from({ length: 4 }, (_, i) => (
    <div key={i} style={{
      width: 14, height: 14, borderRadius: "50%",
      background: i < digits.length ? "#fff" : "rgba(255,255,255,0.3)",
      transition: "background 0.15s",
    }} />
  ));

  const keys = [
    ["1","2","3"],["4","5","6"],["7","8","9"],["","0","⌫"]
  ];

  return (
    <div style={{
      minHeight: "100vh", background: "#2D2D2D",
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      fontFamily: "'Inter', system-ui, sans-serif",
    }}>
      <div style={{ fontSize: 40, marginBottom: 8 }}>📦</div>
      <h2 style={{ color: "#fff", margin: "0 0 4px", fontSize: 22, fontWeight: 800 }}>My Storage</h2>
      <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13, margin: "0 0 36px" }}>Enter PIN to continue</p>

      <div style={{
        display: "flex", gap: 16, marginBottom: 40,
        animation: shake ? "shake 0.4s ease" : "none",
      }}>
        {dots}
      </div>

      {error && <div style={{ color: "#FC8181", fontSize: 12, marginBottom: 16, marginTop: -32 }}>Incorrect PIN</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 72px)", gap: 12 }}>
        {keys.flat().map((k, i) => (
          k === "" ? <div key={i} /> :
          k === "⌫" ? (
            <button key={i} onClick={del} style={{
              height: 72, background: "rgba(255,255,255,0.08)", border: "none",
              borderRadius: 14, color: "#fff", fontSize: 20, cursor: "pointer",
            }}>{k}</button>
          ) : (
            <button key={i} onClick={() => press(k)} style={{
              height: 72, background: "rgba(255,255,255,0.12)", border: "none",
              borderRadius: 14, color: "#fff", fontSize: 22, fontWeight: 700,
              cursor: "pointer", transition: "background 0.1s",
            }}>{k}</button>
          )
        ))}
      </div>

      <style>{`@keyframes shake {
        0%,100%{transform:translateX(0)} 20%,60%{transform:translateX(-8px)} 40%,80%{transform:translateX(8px)}
      }`}</style>
    </div>
  );
}

// ─── Setup Banner ─────────────────────────────────────────────────────────────
function SetupBanner() {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div style={{
      background: "#FEF3C7", borderBottom: "1px solid #FDE68A",
      padding: "12px 16px", fontSize: 13, color: "#92400E",
      display: "flex", gap: 10, alignItems: "flex-start",
    }}>
      <span style={{ fontSize: 16 }}>⚠️</span>
      <div style={{ flex: 1 }}>
        <strong>Supabase not configured yet.</strong> Data won't save until you add your URL and key.{" "}
        See the setup instructions below the artifact.
      </div>
      <button onClick={() => setOpen(false)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, color: "#92400E", padding: 0 }}>×</button>
    </div>
  );
}

// ─── Tag Pill ─────────────────────────────────────────────────────────────────
type TagPillProps = { tag: string; onRemove?: () => void; small?: boolean };

function TagPill({ tag, onRemove, small }: TagPillProps) {
  const { bg, text } = tagColorFor(tag);
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 3,
      background: bg, color: text, borderRadius: 99,
      padding: small ? "2px 7px" : "3px 9px",
      fontSize: small ? 10 : 11, fontWeight: 700, lineHeight: 1.4, whiteSpace: "nowrap",
    }}>
      {tag}
      {onRemove && (
        <span onClick={e => { e.stopPropagation(); onRemove(); }}
          style={{ cursor: "pointer", fontSize: 12, lineHeight: 1, marginLeft: 1, opacity: 0.7 }}>×</span>
      )}
    </span>
  );
}

// ─── Tag Editor ───────────────────────────────────────────────────────────────
type TagEditorProps = { tags: string[]; onChange: (tags: string[]) => void; color: string };

function TagEditor({ tags, onChange, color }: TagEditorProps) {
  const [input, setInput] = useState("");
  const commit = () => {
    const val = input.trim();
    if (val && !tags.includes(val)) onChange([...tags, val]);
    setInput("");
  };
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: tags.length ? 6 : 0 }}>
        {tags.map(t => <TagPill key={t} tag={t} onRemove={() => onChange(tags.filter(x => x !== t))} />)}
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <input value={input} onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); commit(); } }}
          placeholder="Add tag, press Enter"
          style={{ flex: 1, fontSize: 12, padding: "5px 9px", border: `1.5px solid ${color}44`, borderRadius: 8, outline: "none", background: "#FAFAFA" }}
        />
        <button onClick={commit} style={{ background: color, border: "none", borderRadius: 8, color: "#fff", padding: "0 10px", cursor: "pointer", fontSize: 12, fontWeight: 700 }}>+</button>
      </div>
    </div>
  );
}

// ─── Item Card ────────────────────────────────────────────────────────────────
type ItemCardProps = {
  item: Item;
  editing: boolean;
  color: string;
  onDelete: () => void;
  onUpdate: (updated: Item) => void;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
};

function ItemCard({ item, editing, color, onDelete, onUpdate, onImageUpload }: ItemCardProps) {
  const [editingName, setEditingName] = useState(false);
  const [tempName, setTempName] = useState(item.name);
  const [showTagEditor, setShowTagEditor] = useState(false);

  const saveName = () => {
    if (tempName.trim()) onUpdate({ ...item, name: tempName.trim() });
    setEditingName(false);
  };

  return (
    <div style={{
      background: "#fff", borderRadius: 14, overflow: "hidden",
      boxShadow: "0 1px 6px rgba(0,0,0,0.08)", position: "relative",
      border: editing ? `1.5px solid ${color}33` : "1.5px solid transparent",
    }}>
      {editing && (
        <button onClick={onDelete} style={{
          position: "absolute", top: 6, right: 6, zIndex: 2,
          background: "#E53E3E", border: "none", borderRadius: "50%",
          width: 22, height: 22, color: "#fff", fontWeight: 800, fontSize: 14,
          cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
        }}>×</button>
      )}
      <div style={{ height: 100, background: "#F0EEE9", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", cursor: editing ? "pointer" : "default" }}
        onClick={() => { if (editing) { const el = document.getElementById(`img-${item.id}`); if (el) el.click(); } }}>
        {item.image
          ? <img src={item.image} alt={item.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : <span style={{ fontSize: 30 }}>🖼️</span>
        }
        {editing && (
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.28)", display: "flex", alignItems: "center", justifyContent: "center", opacity: 0, transition: "opacity 0.15s" }}
            onMouseEnter={e => { e.currentTarget.style.opacity = "1"; }} onMouseLeave={e => { e.currentTarget.style.opacity = "0"; }}>
            <span style={{ color: "#fff", fontSize: 12, fontWeight: 700 }}>📷 Change</span>
          </div>
        )}
        <input type="file" accept="image/*" id={`img-${item.id}`} style={{ display: "none" }} onChange={onImageUpload} />
      </div>
      <div style={{ padding: "9px 10px 11px" }}>
        {editing && editingName ? (
          <div style={{ display: "flex", gap: 4, marginBottom: 6 }}>
            <input value={tempName} onChange={e => setTempName(e.target.value)} onKeyDown={e => e.key === "Enter" && saveName()} autoFocus
              style={{ flex: 1, fontSize: 12, border: `1.5px solid ${color}`, borderRadius: 6, padding: "3px 6px", outline: "none" }} />
            <button onClick={saveName} style={{ background: color, border: "none", borderRadius: 6, color: "#fff", padding: "0 8px", cursor: "pointer", fontWeight: 700, fontSize: 11 }}>✓</button>
          </div>
        ) : (
          <div onClick={() => editing && (setTempName(item.name), setEditingName(true))}
            style={{ fontSize: 12, fontWeight: 700, color: "#2D2D2D", lineHeight: 1.3, marginBottom: 5, cursor: editing ? "pointer" : "default" }}>
            {item.name}{editing && <span style={{ color: "#bbb", fontSize: 10, marginLeft: 4 }}>✏️</span>}
          </div>
        )}
        {((item.tags?.length ?? 0) > 0 || editing) && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
            {item.tags?.map(t => <TagPill key={t} tag={t} small onRemove={editing ? () => onUpdate({ ...item, tags: item.tags!.filter(x => x !== t) }) : undefined} />)}
            {editing && (
              <span onClick={() => setShowTagEditor(v => !v)} style={{
                display: "inline-flex", alignItems: "center",
                background: `${color}22`, color, borderRadius: 99,
                padding: "2px 7px", fontSize: 10, fontWeight: 700, cursor: "pointer",
              }}>{showTagEditor ? "Done" : "+ Tag"}</span>
            )}
          </div>
        )}
        {editing && showTagEditor && (
          <TagEditor tags={item.tags || []} onChange={tags => onUpdate({ ...item, tags })} color={color} />
        )}
      </div>
    </div>
  );
}

// ─── Box View ─────────────────────────────────────────────────────────────────
type BoxViewProps = { boxId: number; onBack: (() => void) | null };

function BoxView({ boxId, onBack }: BoxViewProps) {
  const [box, setBox] = useState<BoxData | null>(null);
  const [editing, setEditing] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTags, setNewTags] = useState<string[]>([]);
  const [newImage, setNewImage] = useState<string | null>(null);
  const [editingBoxLabel, setEditingBoxLabel] = useState(false);
  const [tempBoxLabel, setTempBoxLabel] = useState("");
  const [localSearch, setLocalSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const color = BOX_COLORS[(boxId - 1) % BOX_COLORS.length];

  useEffect(() => {
    loadBox(boxId).then(data => { setBox(data); setTempBoxLabel(data.label); });
  }, [boxId]);

  const updateBox = useCallback(async (next: BoxData) => {
    setBox(next);
    setSaving(true);
    await saveBox(boxId, next);
    setSaving(false);
  }, [boxId]);

  if (!box) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: "#F7F6F3" }}>
      <div style={{ width: 36, height: 36, border: "3px solid #ccc", borderTopColor: color, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
    </div>
  );

  const q = localSearch.trim().toLowerCase();
  const visibleItems = q
    ? box.items.filter(i => i.name.toLowerCase().includes(q) || (i.tags || []).some(t => t.toLowerCase().includes(q)))
    : box.items;

  const handleAddItem = async () => {
    if (!newName.trim()) return;
    const item: Item = { id: Date.now(), name: newName.trim(), tags: newTags, image: newImage };
    await updateBox({ ...box, items: [...box.items, item] });
    setNewName(""); setNewTags([]); setNewImage(null); setAddingItem(false);
  };

  return (
    <div style={{ minHeight: "100vh", background: "#F7F6F3", fontFamily: "'Inter', system-ui, sans-serif" }}>
      {!isConfigured && <SetupBanner />}
      <div style={{ background: color, padding: "18px 18px 22px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          {onBack && (
            <button onClick={onBack} style={{ background: "rgba(255,255,255,0.25)", border: "none", borderRadius: 8, padding: "5px 11px", color: "#fff", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
              ← All Boxes
            </button>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {saving && <span style={{ color: "rgba(255,255,255,0.7)", fontSize: 11 }}>Saving…</span>}
            <button onClick={() => setEditing(!editing)} style={{ background: editing ? "#fff" : "rgba(255,255,255,0.25)", border: "none", borderRadius: 10, padding: "7px 13px", fontWeight: 700, fontSize: 13, color: editing ? color : "#fff", cursor: "pointer" }}>
              {editing ? "Done" : "Edit"}
            </button>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ background: "rgba(255,255,255,0.25)", borderRadius: 12, width: 46, height: 46, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 800, color: "#fff", flexShrink: 0 }}>{boxId}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            {editingBoxLabel ? (
              <div style={{ display: "flex", gap: 8 }}>
                <input value={tempBoxLabel} onChange={e => setTempBoxLabel(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && (updateBox({ ...box, label: tempBoxLabel.trim() }), setEditingBoxLabel(false))}
                  style={{ flex: 1, fontSize: 20, fontWeight: 700, background: "rgba(255,255,255,0.2)", border: "2px solid rgba(255,255,255,0.5)", borderRadius: 8, padding: "4px 10px", color: "#fff", outline: "none" }} autoFocus />
                <button onClick={() => { updateBox({ ...box, label: tempBoxLabel.trim() }); setEditingBoxLabel(false); }}
                  style={{ background: "#fff", border: "none", borderRadius: 8, padding: "4px 12px", fontWeight: 700, color, cursor: "pointer", fontSize: 13 }}>Save</button>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{box.label}</h1>
                {editing && <button onClick={() => { setTempBoxLabel(box.label); setEditingBoxLabel(true); }} style={{ background: "rgba(255,255,255,0.2)", border: "none", borderRadius: 6, padding: "2px 7px", color: "#fff", cursor: "pointer", fontSize: 12 }}>✏️</button>}
              </div>
            )}
            <div style={{ color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 2 }}>{box.items.length} item{box.items.length !== 1 ? "s" : ""}</div>
          </div>
        </div>

        <div style={{ marginTop: 14, position: "relative" }}>
          <span style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", fontSize: 14 }}>🔍</span>
          <input value={localSearch} onChange={e => setLocalSearch(e.target.value)} placeholder="Search items or tags…"
            style={{ width: "100%", padding: "9px 32px 9px 32px", borderRadius: 10, border: "none", fontSize: 14, background: "rgba(255,255,255,0.2)", color: "#fff", outline: "none", boxSizing: "border-box" }} />
          {localSearch && <button onClick={() => setLocalSearch("")} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "rgba(255,255,255,0.7)", cursor: "pointer", fontSize: 16, padding: 0 }}>×</button>}
        </div>
      </div>

      <div style={{ padding: "18px 14px" }}>
        {q && <div style={{ fontSize: 12, color: "#888", marginBottom: 10 }}>{visibleItems.length} result{visibleItems.length !== 1 ? "s" : ""} for "<strong>{q}</strong>"</div>}
        {visibleItems.length === 0 && !addingItem && (
          <div style={{ textAlign: "center", padding: "40px 20px", color: "#aaa" }}>
            <div style={{ fontSize: 44 }}>{q ? "🔍" : "📦"}</div>
            <div style={{ fontSize: 15, fontWeight: 600, marginTop: 8 }}>{q ? "No matches found" : "This box is empty"}</div>
            {!q && <div style={{ fontSize: 13, marginTop: 4 }}>Tap Edit → Add Item to get started</div>}
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(145px, 1fr))", gap: 12 }}>
          {visibleItems.map(item => (
            <ItemCard key={String(item.id)} item={item} editing={editing} color={color}
              onDelete={() => updateBox({ ...box, items: box.items.filter(i => i.id !== item.id) })}
              onUpdate={updated => updateBox({ ...box, items: box.items.map(i => i.id === item.id ? updated : i) })}
              onImageUpload={async e => {
                const file = e.target.files?.[0]; if (!file) return;
                const dataUrl = await readFileAsDataURL(file);
                updateBox({ ...box, items: box.items.map(i => i.id === item.id ? { ...i, image: dataUrl } : i) });
              }}
            />
          ))}
          {editing && !addingItem && (
            <button onClick={() => setAddingItem(true)} style={{ background: "#fff", border: `2px dashed ${color}`, borderRadius: 14, minHeight: 150, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, cursor: "pointer", color }}>
              <span style={{ fontSize: 28 }}>+</span>
              <span style={{ fontSize: 12, fontWeight: 700 }}>Add Item</span>
            </button>
          )}
        </div>

        {addingItem && (
          <div style={{ background: "#fff", borderRadius: 16, padding: 18, marginTop: 14, boxShadow: "0 2px 12px rgba(0,0,0,0.1)" }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 700, color: "#2D2D2D" }}>New Item</h3>
            <input placeholder="Item name" value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => e.key === "Enter" && handleAddItem()}
              style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #ddd", borderRadius: 9, fontSize: 14, marginBottom: 10, boxSizing: "border-box", outline: "none" }} autoFocus />
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#888", marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.05em" }}>Tags</div>
              <TagEditor tags={newTags} onChange={setNewTags} color={color} />
            </div>
            {newImage ? (
              <div style={{ position: "relative", marginBottom: 10 }}>
                <img src={newImage} alt="preview" style={{ width: "100%", height: 120, objectFit: "cover", borderRadius: 9 }} />
                <button onClick={() => setNewImage(null)} style={{ position: "absolute", top: 6, right: 6, background: "#E53E3E", border: "none", borderRadius: "50%", width: 22, height: 22, color: "#fff", fontWeight: 800, cursor: "pointer", fontSize: 14 }}>×</button>
              </div>
            ) : (
              <button onClick={() => fileRef.current?.click()} style={{ width: "100%", background: "#F7F6F3", border: "1.5px dashed #ccc", borderRadius: 9, padding: "12px", color: "#999", cursor: "pointer", fontSize: 13, marginBottom: 10 }}>
                📷 Add Photo (optional)
              </button>
            )}
            <input type="file" accept="image/*" ref={fileRef} style={{ display: "none" }} onChange={async e => { const f = e.target.files?.[0]; if (f) setNewImage(await readFileAsDataURL(f)); }} />
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => { setAddingItem(false); setNewName(""); setNewTags([]); setNewImage(null); }} style={{ flex: 1, padding: "10px", border: "1.5px solid #ddd", borderRadius: 9, background: "#fff", cursor: "pointer", fontWeight: 600, fontSize: 13, color: "#666" }}>Cancel</button>
              <button onClick={handleAddItem} disabled={!newName.trim()} style={{ flex: 2, padding: "10px", border: "none", borderRadius: 9, background: newName.trim() ? color : "#ccc", color: "#fff", cursor: newName.trim() ? "pointer" : "default", fontWeight: 700, fontSize: 13 }}>Add Item</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
type DashboardProps = { onSelectBox: (id: number) => void };

function Dashboard({ onSelectBox }: DashboardProps) {
  const [boxes, setBoxes] = useState<BoxData[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);

  useEffect(() => {
    loadAllBoxes().then(all => { setBoxes(all); setLoaded(true); });
  }, []);

  const runSearch = useCallback((q: string) => {
    if (!q.trim()) { setSearchResults(null); return; }
    const lower = q.trim().toLowerCase();
    const results: SearchResult[] = [];
    boxes.forEach((box, i) => {
      box.items.forEach(item => {
        const nameMatch = item.name.toLowerCase().includes(lower);
        const tagMatch = (item.tags || []).some(t => t.toLowerCase().includes(lower));
        if (nameMatch || tagMatch) results.push({ boxId: i + 1, boxLabel: box.label, item });
      });
    });
    setSearchResults(results);
  }, [boxes]);

  useEffect(() => { runSearch(search); }, [search, runSearch]);

  if (!loaded) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: "#F7F6F3" }}>
      <div style={{ textAlign: "center" }}><div style={{ fontSize: 40 }}>📦</div><div style={{ color: "#888", marginTop: 8 }}>Loading…</div></div>
    </div>
  );

  const isSearching = search.trim().length > 0;

  return (
    <div style={{ minHeight: "100vh", background: "#F7F6F3", fontFamily: "'Inter', system-ui, sans-serif" }}>
      {!isConfigured && <SetupBanner />}
      <div style={{ background: "#2D2D2D", padding: "24px 18px 20px" }}>
        <div style={{ fontSize: 26, marginBottom: 2 }}>📦</div>
        <h1 style={{ margin: "0 0 2px", color: "#fff", fontSize: 24, fontWeight: 800 }}>My Storage</h1>
        <p style={{ margin: "0 0 14px", color: "rgba(255,255,255,0.5)", fontSize: 13 }}>Tap a box · scan NFC to jump in</p>
        <div style={{ position: "relative" }}>
          <span style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", fontSize: 14 }}>🔍</span>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search all boxes by name or tag…"
            style={{ width: "100%", padding: "10px 36px 10px 32px", borderRadius: 11, border: "none", fontSize: 14, background: "rgba(255,255,255,0.12)", color: "#fff", outline: "none", boxSizing: "border-box" }} />
          {search && <button onClick={() => setSearch("")} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "rgba(255,255,255,0.6)", cursor: "pointer", fontSize: 18, padding: 0 }}>×</button>}
        </div>
      </div>

      {isSearching ? (
        <div style={{ padding: "16px 14px" }}>
          <div style={{ fontSize: 12, color: "#888", marginBottom: 12 }}>{searchResults?.length || 0} result{searchResults?.length !== 1 ? "s" : ""} for "<strong>{search}</strong>"</div>
          {searchResults?.length === 0 && (
            <div style={{ textAlign: "center", padding: "40px 20px", color: "#aaa" }}>
              <div style={{ fontSize: 40 }}>🔍</div>
              <div style={{ fontSize: 15, fontWeight: 600, marginTop: 8 }}>Nothing found</div>
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {searchResults?.map((r, idx) => {
              const color = BOX_COLORS[(r.boxId - 1) % BOX_COLORS.length];
              return (
                <button key={idx} onClick={() => onSelectBox(r.boxId)} style={{ background: "#fff", border: "none", borderRadius: 14, padding: 0, cursor: "pointer", textAlign: "left", boxShadow: "0 1px 6px rgba(0,0,0,0.08)", display: "flex", overflow: "hidden" }}>
                  <div style={{ width: 60, height: 60, background: "#F0EEE9", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 22, overflow: "hidden" }}>
                    {r.item.image ? <img src={r.item.image} alt={r.item.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : "🖼️"}
                  </div>
                  <div style={{ padding: "10px 12px", flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#2D2D2D", marginBottom: 3 }}>{r.item.name}</div>
                    {(r.item.tags?.length ?? 0) > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 3, marginBottom: 4 }}>{r.item.tags?.map(t => <TagPill key={t} tag={t} small />)}</div>}
                    <div style={{ fontSize: 11, color: "#fff", background: color, display: "inline-block", borderRadius: 6, padding: "2px 7px", fontWeight: 700 }}>Box {r.boxId} · {r.boxLabel}</div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", paddingRight: 12, color: "#ccc", fontSize: 16 }}>›</div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div style={{ padding: "18px 14px", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(148px, 1fr))", gap: 12 }}>
          {boxes.map((box, i) => {
            const id = i + 1;
            const color = BOX_COLORS[i % BOX_COLORS.length];
            const allTags = [...new Set(box.items.flatMap(it => it.tags || []))].slice(0, 3);
            return (
              <button key={id} onClick={() => onSelectBox(id)} style={{ background: "#fff", border: "none", borderRadius: 15, padding: 0, cursor: "pointer", overflow: "hidden", textAlign: "left", boxShadow: "0 1px 6px rgba(0,0,0,0.08)", display: "block" }}
                onMouseDown={e => { e.currentTarget.style.transform = "scale(0.97)"; }} onMouseUp={e => { e.currentTarget.style.transform = "scale(1)"; }}>
                <div style={{ height: 7, background: color }} />
                <div style={{ padding: "12px 13px 14px" }}>
                  <div style={{ fontSize: 20, fontWeight: 800, color: "#2D2D2D" }}>{id}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#2D2D2D", marginTop: 2, lineHeight: 1.3 }}>{box.label}</div>
                  <div style={{ fontSize: 11, color: "#aaa", marginTop: 3, marginBottom: allTags.length ? 6 : 0 }}>{box.items.length} item{box.items.length !== 1 ? "s" : ""}</div>
                  {allTags.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>{allTags.map(t => <TagPill key={t} tag={t} small />)}</div>}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Root ─────────────────────────────────────────────────────────────────────
export default function App() {
  const [authed, setAuthed] = useState(() => sessionStorage.getItem(PIN_STORAGE_KEY) === "1");
  const [activeBox, setActiveBox] = useState<number | null>(getBoxParam);

  if (!authed) return <PinScreen onUnlock={() => setAuthed(true)} />;

  return (
    <>
      <style>{`
        * { box-sizing: border-box; }
        body { margin: 0; }
        @keyframes spin { to { transform: rotate(360deg); } }
        input::placeholder { color: rgba(255,255,255,0.4); }
        button:focus-visible { outline: 2px solid #3D405B; outline-offset: 2px; }
      `}</style>
      {activeBox
        ? <BoxView boxId={activeBox} onBack={() => setActiveBox(null)} />
        : <Dashboard onSelectBox={setActiveBox} />
      }
    </>
  );
}
