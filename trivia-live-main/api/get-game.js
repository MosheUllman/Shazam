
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

  const gameId = String(req.query.gameId || "").trim();

  if (!gameId) {
    return res.status(400).json({
      success: false,
      message: "A game ID is required."
    });
  }

  try {
    // Load the game
    const { data: game, error: gameError } = await supabase
      .from("games")
      .select("*")
      .eq("id", gameId)
      .single();

    if (gameError) throw gameError;

    // Load players belonging to this game
    const { data: players, error: playersError } = await supabase
      .from("players")
      .select("*")
      .eq("game_id", gameId)
      .order("joined_at", { ascending: true });

    if (playersError) throw playersError;

    // Load questions belonging to this game
    const { data: questions, error: questionsError } = await supabase
      .from("questions")
      .select("*")
      .eq("game_id", gameId)
      .order("question_number", { ascending: true });

    if (questionsError) throw questionsError;

    // Return everything together
    return res.status(200).json({
      success: true,
      game,
      players: players || [],
      questions: questions || []
    });

  } catch (error) {
    console.error("Get game error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not load this game.",
      details: error.message || "Unknown error."
    });
  }
}
