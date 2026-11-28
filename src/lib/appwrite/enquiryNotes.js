import { ID, Query } from "node-appwrite";
import { appwriteConfig } from "./config.js";
import { getAppwriteServer } from "./server.js";
import { APPWRITE_READ_TIMEOUTS, withReadTimeout } from "./readTimeout.js";

const MAX_NOTE_LENGTH = 2000;
const VALID_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/;

function validateId(id, label) {
  if (!VALID_ID_REGEX.test(id || "")) {
    const err = new Error(`Invalid ${label}.`);
    err.statusCode = 400;
    throw err;
  }
}

function validateNoteText(rawNote) {
  if (typeof rawNote !== "string") {
    const err = new Error("Note text is required.");
    err.statusCode = 400;
    throw err;
  }
  const trimmed = rawNote.trim();
  if (!trimmed) {
    const err = new Error("Note cannot be empty.");
    err.statusCode = 400;
    throw err;
  }
  if (trimmed.length > MAX_NOTE_LENGTH) {
    const err = new Error(`Note must be ${MAX_NOTE_LENGTH} characters or fewer.`);
    err.statusCode = 400;
    throw err;
  }
  return trimmed;
}

function mapNoteRow(row) {
  return {
    $id: row.$id,
    enquiryId: row.enquiryId,
    authorId: row.authorId,
    authorName: row.authorName,
    note: row.note,
    $createdAt: row.$createdAt,
    $updatedAt: row.$updatedAt,
  };
}

async function assertEnquiryExists(tablesDB, enquiryId) {
  try {
    await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.enquiriesTableId,
      rowId: enquiryId,
    });
  } catch (error) {
    if (error?.code === 404) {
      const err = new Error("Enquiry not found.");
      err.statusCode = 404;
      throw err;
    }
    throw error;
  }
}

export async function listEnquiryNotes(enquiryId) {
  validateId(enquiryId, "enquiry ID");
  const { tablesDB } = getAppwriteServer();

  await withReadTimeout(() => assertEnquiryExists(tablesDB, enquiryId), {
    timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
    operation: "listEnquiryNotes.assertEnquiryExists",
  });

  const res = await withReadTimeout(
    () =>
      tablesDB.listRows({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.enquiryNotesTableId,
        queries: [
          Query.equal("enquiryId", enquiryId),
          Query.orderAsc("$createdAt"),
          Query.limit(100),
        ],
        total: true,
      }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
      operation: "listEnquiryNotes.listRows",
    }
  );

  return {
    total: res.total || 0,
    notes: (res.rows || []).map(mapNoteRow),
  };
}

export async function createEnquiryNote(enquiryId, admin, rawNote) {
  validateId(enquiryId, "enquiry ID");
  const cleanNote = validateNoteText(rawNote);

  const authorId = String(admin?.id || "").trim();
  const authorName = String(
    admin?.name || admin?.email || "Administrator"
  )
    .trim()
    .slice(0, 150);

  if (!authorId) {
    const err = new Error("Authenticated administrator identity is required.");
    err.statusCode = 401;
    throw err;
  }

  const { tablesDB } = getAppwriteServer();
  await assertEnquiryExists(tablesDB, enquiryId);

  const created = await tablesDB.createRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.enquiryNotesTableId,
    rowId: ID.unique(),
    data: {
      enquiryId,
      authorId: authorId.slice(0, 100),
      authorName,
      note: cleanNote,
    },
  });

  return mapNoteRow(created);
}

export async function updateEnquiryNote(enquiryId, noteId, rawNote) {
  validateId(enquiryId, "enquiry ID");
  validateId(noteId, "note ID");
  const cleanNote = validateNoteText(rawNote);

  const { tablesDB } = getAppwriteServer();

  let existing;
  try {
    existing = await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.enquiryNotesTableId,
      rowId: noteId,
    });
  } catch (error) {
    if (error?.code === 404) {
      const err = new Error("Note not found.");
      err.statusCode = 404;
      throw err;
    }
    throw error;
  }

  if (existing.enquiryId !== enquiryId) {
    const err = new Error("Note does not belong to this enquiry.");
    err.statusCode = 404;
    throw err;
  }

  // Preserve original authorId and authorName; update only note text
  const updated = await tablesDB.updateRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.enquiryNotesTableId,
    rowId: noteId,
    data: { note: cleanNote },
  });

  return mapNoteRow(updated);
}

export async function deleteEnquiryNote(enquiryId, noteId) {
  validateId(enquiryId, "enquiry ID");
  validateId(noteId, "note ID");

  const { tablesDB } = getAppwriteServer();

  let existing;
  try {
    existing = await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.enquiryNotesTableId,
      rowId: noteId,
    });
  } catch (error) {
    if (error?.code === 404) {
      const err = new Error("Note not found.");
      err.statusCode = 404;
      throw err;
    }
    throw error;
  }

  if (existing.enquiryId !== enquiryId) {
    const err = new Error("Note does not belong to this enquiry.");
    err.statusCode = 404;
    throw err;
  }

  await tablesDB.deleteRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.enquiryNotesTableId,
    rowId: noteId,
  });

  return { deleted: true, noteId };
}

