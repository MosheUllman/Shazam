
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed."
    });
  }

  try {
    const { gameId, questionNumber } = req.body || {};

    if (!gameId || !Number.isInteger(Number(questionNumber)) || Number(questionNumber) < 1) {
      return res.status(400).json({
        success: false,
        message: "Game ID and a valid question number are required."
      });
    }

    const { data: game, error: gameError } = await supabase
      .from("games")
      .select("id")
      .eq("id", gameId)
      .maybeSingle();

    if (gameError) throw gameError;

    if (!game) {
      return res.status(404).json({
        success: false,
        message: "Game not found."
      });
    }

    const { data: question, error: questionError } = await supabase
      .from("questions")
      .select("id")
      .eq("game_id", gameId)
      .eq("question_number", Number(questionNumber))
      .maybeSingle();

    if (questionError) throw questionError;

    if (!question) {
      return res.status(404).json({
        success: false,
        message: "That question has not been saved to this game yet."
      });
    }

    const { data, error } = await supabase
      .from("game_display_state")
      .upsert({
        game_id: gameId,
        question_number: Number(questionNumber),
        updated_at: new Date().toISOString()
      }, {
        onConflict: "game_id"
      })
      .select()
      .single();

    if (error) throw error;

    return res.status(200).json({
      success: true,
      display: data
    });

  } catch (error) {
    console.error("Set current round error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not update the current round.",
      details: error.message
    });
  }
}
