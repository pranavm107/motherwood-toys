"use client";

import { useEffect, useState } from "react";
import {
  Lock,
  Pencil,
  Trash2,
  Send,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
  Check,
} from "lucide-react";

function formatTimestamp(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export default function EnquiryNotesPanel({ enquiryId }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [newNote, setNewNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editingText, setEditingText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    if (!enquiryId) return;
    let active = true;

    fetch(`/api/admin/enquiries/${enquiryId}/notes`, {
      credentials: "same-origin",
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !data.ok) {
          setError(data.error || "Unable to load internal notes.");
          return;
        }
        setError("");
        setNotes(data.notes || []);
      })
      .catch(() => {
        if (active) setError("Network error while loading internal notes.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [enquiryId]);

  const handleAddNote = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const trimmed = newNote.trim();
    if (!trimmed) {
      setError("Please enter a note before saving.");
      return;
    }
    if (trimmed.length > 2000) {
      setError("Note must be 2000 characters or fewer.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/enquiries/${enquiryId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ note: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Unable to save note.");
        return;
      }

      setNotes((prev) => [...prev, data.note]);
      setNewNote("");
      setSuccess("Internal note saved.");
    } catch {
      setError("Network error while saving note.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (noteId) => {
    setError("");
    setSuccess("");
    const trimmed = editingText.trim();
    if (!trimmed) {
      setError("Note cannot be empty.");
      return;
    }

    setSavingEdit(true);
    try {
      const res = await fetch(
        `/api/admin/enquiries/${enquiryId}/notes/${noteId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ note: trimmed }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Unable to update note.");
        return;
      }

      setNotes((prev) =>
        prev.map((n) => (n.$id === noteId ? data.note : n))
      );
      setEditingId(null);
      setEditingText("");
      setSuccess("Internal note updated.");
    } catch {
      setError("Network error while updating note.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteNote = async (noteId) => {
    if (!window.confirm("Delete this private internal note?")) return;
    setError("");
    setSuccess("");
    try {
      const res = await fetch(
        `/api/admin/enquiries/${enquiryId}/notes/${noteId}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Unable to delete note.");
        return;
      }
      setNotes((prev) => prev.filter((n) => n.$id !== noteId));
      setSuccess("Internal note deleted.");
    } catch {
      setError("Network error while deleting note.");
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[#E6DDD0] bg-[#F8F5EF]/80 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-[#B86D4D]" />
          <h3 className="font-serif text-base text-[#35251D]">
            Private Internal Notes (Admin Only)
          </h3>
        </div>
        <span className="rounded-full bg-[#F0E9DE] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B5A4E]">
          Never sent to customer
        </span>
      </div>

      {error && (
        <p role="alert" className="flex items-center gap-1.5 text-xs text-[#B86D4D]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}

      {success && (
        <p role="status" className="flex items-center gap-1.5 text-xs text-[#405B45]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          {success}
        </p>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-3 text-xs text-[#5C4E43]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#405B45]" />
          Loading internal notes...
        </div>
      ) : notes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#DFD4C4] bg-white/70 px-3 py-4 text-center text-xs text-[#6B5A4E]">
          No internal notes yet for this enquiry.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {notes.map((item) => {
            const isEditing = editingId === item.$id;
            const wasEdited =
              item.$updatedAt &&
              item.$createdAt &&
              item.$updatedAt !== item.$createdAt;

            return (
              <li
                key={item.$id}
                className="rounded-xl border border-[#E6DDD0] bg-white p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[#35251D]">
                      {item.authorName}
                    </span>
                    <span className="ml-2 text-[11px] text-[#6B5A4E]">
                      {formatTimestamp(item.$createdAt)}
                      {wasEdited ? " (edited)" : ""}
                    </span>
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.$id);
                          setEditingText(item.note);
                          setError("");
                          setSuccess("");
                        }}
                        aria-label="Edit note"
                        className="rounded-lg p-1 text-[#35251D] hover:bg-[#F0E9DE]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(item.$id)}
                        aria-label="Delete note"
                        className="rounded-lg p-1 text-[#B86D4D] hover:bg-[#F0E9DE]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="mt-2 space-y-2">
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] p-2.5 text-xs text-[#252821]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setEditingText("");
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] px-3 py-1 text-[11px] font-semibold text-[#35251D]"
                      >
                        <X className="h-3 w-3" /> Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveEdit(item.$id)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#405B45] px-3 py-1 text-[11px] font-semibold text-white disabled:opacity-60"
                      >
                        <Check className="h-3 w-3" />{" "}
                        {savingEdit ? "Saving..." : "Save"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-[#35251D]">
                    {item.note}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Add Note Form */}
      <form onSubmit={handleAddNote} className="space-y-2 pt-1">
        <textarea
          rows={2}
          maxLength={2000}
          value={newNote}
          onChange={(e) => setNewNote(e.target.value)}
          placeholder="Add a private note (e.g. quote shared, wood availability, follow-up reminder)..."
          className="w-full rounded-xl border border-[#DFD4C4] bg-white p-2.5 text-xs text-[#252821] outline-hidden focus:border-[#405B45]"
        />
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[#6B5A4E]">
            {newNote.length} / 2000
          </span>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#35251D] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4B362B] disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            {submitting ? "Saving..." : "Add Internal Note"}
          </button>
        </div>
      </form>
    </div>
  );
}

