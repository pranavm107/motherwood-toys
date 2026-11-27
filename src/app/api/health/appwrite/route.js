import { NextResponse } from "next/server";
import { appwriteConfig } from "@/lib/appwrite/config";
import { getAppwriteServer } from "@/lib/appwrite/server";

export async function GET() {
  try {
    const { tablesDB } = getAppwriteServer();

    await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.productsTableId,
      queries: [],
      total: false,
    });

    return NextResponse.json(
      { ok: true, status: "connected" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Appwrite health check failed:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });

    const status =
      typeof error?.code === "number" && error.code >= 400 && error.code < 600
        ? error.code
        : 500;

    return NextResponse.json(
      { ok: false, status: "error" },
      { status }
    );
  }
}
