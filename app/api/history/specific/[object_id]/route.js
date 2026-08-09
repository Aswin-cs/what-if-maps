import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import connectDb from "@/lib/connectDb";
import UserHistory from "@/models/UserHistory";
import SavedDecision from "@/models/SavedDecision";

export async function GET(req, { params }) {
  try {
    const session = await getServerSession(authOptions);

    if (!session || !session.user) {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Please sign in." },
        { status: 401 }
      );
    }

    const resolvedParams = await (params instanceof Promise ? params : Promise.resolve(params || {}));
    const object_id = resolvedParams?.object_id;

    if (!object_id || object_id === "undefined" || object_id === "null") {
      return NextResponse.json(
        { success: false, error: "Valid object_id is required." },
        { status: 400 }
      );
    }

    const userEmail = session.user.email?.toLowerCase();
    if (!userEmail) {
      return NextResponse.json(
        { success: false, error: "Email missing from session." },
        { status: 401 }
      );
    }

    await connectDb();

    let historyItem = null;

    // 1. Lookup in current user's history
    const userDoc = await UserHistory.findOne({ email: userEmail });
    if (userDoc && userDoc.history) {
      historyItem = userDoc.history.find(
        (item) => item._id && item._id.toString() === object_id.toString()
      );
    }

    // 2. Global lookup by scenario _id (supports shared scenario links)
    if (!historyItem) {
      const globalDoc = await UserHistory.findOne({ "history._id": object_id });
      if (globalDoc && globalDoc.history) {
        historyItem = globalDoc.history.find(
          (item) => item._id && item._id.toString() === object_id.toString()
        );
      }
    }

    // 3. Fallback lookup: match by SavedDecision obj_id or subdocument _id
    if (!historyItem) {
      const savedDoc = await SavedDecision.findOne({
        $or: [
          { "savedDecisions._id": object_id },
          { "savedDecisions.obj_id": object_id },
        ],
      });

      if (savedDoc && savedDoc.savedDecisions) {
        const matchingDecision = savedDoc.savedDecisions.find(
          (d) =>
            (d._id && d._id.toString() === object_id.toString()) ||
            (d.obj_id && d.obj_id.toString() === object_id.toString())
        );

        if (matchingDecision && matchingDecision.obj_id) {
          const parentDoc = await UserHistory.findOne({ "history._id": matchingDecision.obj_id });
          if (parentDoc && parentDoc.history) {
            historyItem = parentDoc.history.find(
              (item) => item._id && item._id.toString() === matchingDecision.obj_id.toString()
            );
          }
        }
      }
    }

    if (!historyItem) {
      return NextResponse.json(
        { success: false, error: `History item with id '${object_id}' not found.` },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        _id: historyItem._id.toString(),
        userPrompt: historyItem.userPrompt,
        ai_response: historyItem.ai_response,
        createdAt: historyItem.createdAt,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error in GET /api/history/specific/[object_id]:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}


