package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"math"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHealthEndpoint(t *testing.T) {
	router := newAppRouter(NewBackendApp())

	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}

	var resp HealthResponse
	if err := json.NewDecoder(rec.Body).Decode(&resp); err != nil {
		t.Fatalf("failed to decode health response: %v", err)
	}
	if resp.Status != "ok" || resp.Service != "airway-go-backend" || len(resp.Capabilities) == 0 {
		t.Fatalf("unexpected health response: %+v", resp)
	}
}

func TestSortieTelemetryAndStats(t *testing.T) {
	store := NewTelemetryStore()
	router := newRouter(store)

	payload := SortieTelemetry{
		Callsign:         "WARTHOG-1",
		Mode:             "sortie",
		Score:            14500,
		Grade:            "S",
		EnemiesKilled:    42,
		TanksDestroyed:   6,
		BunkersDestroyed: 3,
		ElapsedSeconds:   185,
	}
	body, _ := json.Marshal(payload)

	postReq := httptest.NewRequest(http.MethodPost, "/api/sortie/telemetry", bytes.NewReader(body))
	postReq.Header.Set("Content-Type", "application/json")
	postRec := httptest.NewRecorder()
	router.ServeHTTP(postRec, postReq)

	if postRec.Code != http.StatusCreated {
		t.Fatalf("expected status 201, got %d", postRec.Code)
	}

	statsReq := httptest.NewRequest(http.MethodGet, "/api/sortie/stats", nil)
	statsRec := httptest.NewRecorder()
	router.ServeHTTP(statsRec, statsReq)

	if statsRec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", statsRec.Code)
	}

	var stats SortieStatsResponse
	if err := json.NewDecoder(statsRec.Body).Decode(&stats); err != nil {
		t.Fatalf("failed to decode stats response: %v", err)
	}
	if stats.TotalSorties != 1 || stats.HighestScore != 14500 || stats.TotalTanksDestroyed != 6 {
		t.Fatalf("unexpected stats: %+v", stats)
	}
	if len(stats.RecentSorties) != 1 || stats.RecentSorties[0].Callsign != "WARTHOG-1" {
		t.Fatalf("unexpected recent sorties: %+v", stats.RecentSorties)
	}
}

func TestTelemetryRejectsNegativeScore(t *testing.T) {
	store := NewTelemetryStore()
	router := newRouter(store)

	req := httptest.NewRequest(http.MethodPost, "/api/sortie/telemetry", bytes.NewBufferString(`{"score":-10}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected status 400, got %d", rec.Code)
	}
}

func TestAuthoritativeSortieEvaluationAndLeaderboard(t *testing.T) {
	router := newAppRouter(NewBackendApp())

	// Submit pilot 1 (high score S+ sortie)
	sub1 := LeaderboardSubmitRequest{
		UID: "pilot_ace_01",
		SortieEvaluationRequest: SortieEvaluationRequest{
			Callsign:            "FUJI-01",
			Mode:                "sortie",
			Outcome:             "MISSION_COMPLETE",
			EnemiesKilled:       80,
			TanksDestroyed:      12,
			BunkersDestroyed:    8,
			BombDirectHits:      10,
			GrazeCount:          60,
			BulletsCanceled:     80,
			FriendlyFireCount:   0,
			BulletsFired:        400,
			ElapsedSeconds:      120,
			SurvivingFriendlies: 26,
			SectorsCleared:      8,
		},
	}
	b1, _ := json.Marshal(sub1)
	req1 := httptest.NewRequest(http.MethodPost, "/api/leaderboard/submit", bytes.NewReader(b1))
	rec1 := httptest.NewRecorder()
	router.ServeHTTP(rec1, req1)

	if rec1.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", rec1.Code, rec1.Body.String())
	}

	var resp1 LeaderboardSubmitResponse
	if err := json.NewDecoder(rec1.Body).Decode(&resp1); err != nil {
		t.Fatalf("decode submit response: %v", err)
	}
	if resp1.Evaluation.Grade != "S+" || resp1.Standing.Rank != 1 || !resp1.Standing.IsPersonalBest {
		t.Fatalf("unexpected pilot 1 evaluation/standing: %+v", resp1)
	}

	// Submit pilot 2 with lower score and verify binary search ranking puts pilot 2 at rank 2
	sub2 := LeaderboardSubmitRequest{
		UID: "pilot_rookie_02",
		SortieEvaluationRequest: SortieEvaluationRequest{
			Callsign:            "VIPER-2",
			Mode:                "sortie",
			Outcome:             "MISSION_COMPLETE",
			EnemiesKilled:       20,
			TanksDestroyed:      2,
			BunkersDestroyed:    2,
			SurvivingFriendlies: 10,
			ElapsedSeconds:      100,
		},
	}
	b2, _ := json.Marshal(sub2)
	req2 := httptest.NewRequest(http.MethodPost, "/api/leaderboard/submit", bytes.NewReader(b2))
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)

	var resp2 LeaderboardSubmitResponse
	if err := json.NewDecoder(rec2.Body).Decode(&resp2); err != nil {
		t.Fatalf("decode pilot 2 submit: %v", err)
	}
	if resp2.Standing.Rank != 2 || resp2.Standing.TotalPlayers != 2 {
		t.Fatalf("expected rank 2 of 2, got %+v", resp2.Standing)
	}

	// Callsign update syncs across profile & leaderboard
	csBody, _ := json.Marshal(CallsignUpdateRequest{UID: "pilot_ace_01", Callsign: "J35_SKY"})
	csReq := httptest.NewRequest(http.MethodPost, "/api/pilot/callsign", bytes.NewReader(csBody))
	csRec := httptest.NewRecorder()
	router.ServeHTTP(csRec, csReq)
	if csRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on callsign update, got %d", csRec.Code)
	}

	// Verify leaderboard order & updated callsign
	lbReq := httptest.NewRequest(http.MethodGet, "/api/leaderboard?mode=sortie&limit=10", nil)
	lbRec := httptest.NewRecorder()
	router.ServeHTTP(lbRec, lbReq)
	var lbPayload struct {
		Mode    string             `json:"mode"`
		Entries []LeaderboardEntry `json:"entries"`
	}
	if err := json.NewDecoder(lbRec.Body).Decode(&lbPayload); err != nil {
		t.Fatalf("decode leaderboard: %v", err)
	}
	if len(lbPayload.Entries) != 2 || lbPayload.Entries[0].Callsign != "J35_SKY" {
		t.Fatalf("unexpected leaderboard entries: %+v", lbPayload.Entries)
	}
}

func TestTerrainChunkBinaryAndCCIPBallistics(t *testing.T) {
	router := newAppRouter(NewBackendApp())

	chunkReq := httptest.NewRequest(http.MethodGet, "/api/terrain/chunk?zCenter=-160", nil)
	chunkRec := httptest.NewRecorder()
	router.ServeHTTP(chunkRec, chunkReq)

	if chunkRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for terrain chunk, got %d", chunkRec.Code)
	}
	if chunkRec.Body.Len() != ChunkByteLength {
		t.Fatalf("expected %d bytes, got %d", ChunkByteLength, chunkRec.Body.Len())
	}

	firstHeight := math.Float32frombits(binary.LittleEndian.Uint32(chunkRec.Body.Bytes()[:4]))
	if math.IsNaN(float64(firstHeight)) || firstHeight < 0 {
		t.Fatalf("invalid terrain height: %f", firstHeight)
	}

	ccipPayload, _ := json.Marshal(CCIPRequest{
		X: 0, Y: 11.2, Z: -40, SpeedMultiplier: 1.2, ScrollSpeed: 14.2,
	})
	ccipReq := httptest.NewRequest(http.MethodPost, "/api/ballistics/ccip", bytes.NewReader(ccipPayload))
	ccipRec := httptest.NewRecorder()
	router.ServeHTTP(ccipRec, ccipReq)

	if ccipRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for CCIP solver, got %d", ccipRec.Code)
	}
	var ccipResp CCIPResponse
	if err := json.NewDecoder(ccipRec.Body).Decode(&ccipResp); err != nil {
		t.Fatalf("decode ccip response: %v", err)
	}
	if ccipResp.TimeToImpact <= 0 || len(ccipResp.TrajectoryArc) != 15 {
		t.Fatalf("unexpected CCIP response: %+v", ccipResp)
	}
}

func BenchmarkBuildCanyonChunkBinary(b *testing.B) {
	buf := make([]byte, ChunkByteLength)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		BuildCanyonChunkBinary(float64(i)*-160.0, buf)
	}
}
