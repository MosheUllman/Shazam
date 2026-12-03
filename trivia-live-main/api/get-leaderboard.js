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
    const { gameId } = req.query;

    if (!gameId) {
      return res.status(400).json({
        success: false,
        message: "Game ID is required."
      });
    }

    const { data: players, error: playersError } = await supabase
      .from("players")
      .select("id, name")
      .eq("game_id", gameId);

    if (playersError) throw playersError;

    const { data: scores, error: scoresError } = await supabase
      .from("round_scores")
      .select("player_id, score")
      .eq("game_id", gameId);

    if (scoresError) throw scoresError;

    const totals = {};

    for (const player of players || []) {
      totals[player.id] = {
        playerId: player.id,
        name: player.name,
        totalScore: 0
      };
    }

    for (const entry of scores || []) {
      if (totals[entry.player_id]) {
        totals[entry.player_id].totalScore += Number(entry.score) || 0;
      }
    }

    const leaderboard = Object.values(totals)
      .sort((a, b) => b.totalScore - a.totalScore);

    let currentRank = 0;
    let previousScore = null;

    leaderboard.forEach((player, index) => {
      if (player.totalScore !== previousScore) {
        currentRank = index + 1;
      }

      player.rank = currentRank;
      previousScore = player.totalScore;
    });

    return res.status(200).json({
      success: true,
      leaderboard
    });

  } catch (error) {
    console.error("Leaderboard error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not load leaderboard.",
      details: error.message || "Unknown error."
    });
  }
}
