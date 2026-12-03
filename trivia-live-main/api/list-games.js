import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed."
    });
  }

  try {
    const { data, error } = await supabase
      .from("games")
      .select("id, name, status, created_at")
      .order("created_at", { ascending: false });

    if (error) throw error;

    return res.status(200).json({
      success: true,
      games: data || []
    });

  } catch (error) {
    console.error("List games error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not load previous games.",
      details: error.message || "Unknown error."
    });
  }
}
