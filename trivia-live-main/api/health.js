
import { createClient } from "@supabase/supabase-js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseSecret = process.env.SUPABASE_SECRET_KEY;

  if (!supabaseUrl || !supabaseSecret) {
    return res.status(500).json({
      success: false,
      message: "Supabase environment variables are missing."
    });
  }

  try {
    const supabase = createClient(
      supabaseUrl,
      supabaseSecret,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );

    const { data, error } = await supabase
      .from("games")
      .select("id")
      .limit(1);

    if (error) {
      console.error("Supabase connection error:", error);

      return res.status(500).json({
        success: false,
        message: "Supabase connection failed.",
        details: error.message
      });
    }

    return res.status(200).json({
      success: true,
      message: "Supabase connection successful!",
      database: "Connected",
      gamesTable: "Accessible",
      existingGames: data.length
    });

  } catch (error) {
    console.error("Server error:", error);

    return res.status(500).json({
      success: false,
      message: "Server connection error."
    });
  }
}
