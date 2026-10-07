import { http, HttpResponse } from 'msw';
import { API_BASE_URL } from '../../constants';

export const handlers = [
  // Auth Sync
  http.post(`${API_BASE_URL}/auth-sync`, () => {
    return HttpResponse.json({
      user: {
        userId: 'mock-user-123',
        username: 'MockRobot',
        email: 'mock@example.com',
        isPremiumUser: false,
      },
    });
  }),

  // List Games
  http.get(`${API_BASE_URL}/list-games`, () => {
    return HttpResponse.json({
      availableGames: [
        {
          id: 1,
          name: 'Practice Match',
          hostName: 'System',
          playerCount: 1,
          status: 'waiting',
        },
      ],
      myGames: [],
    });
  }),

  // Create Game
  http.post(`${API_BASE_URL}/create-game`, () => {
    return HttpResponse.json({
      gameId: 101,
    });
  }),

  // Get Game State
  http.get(`${API_BASE_URL}/get-game-state/:id`, ({ params }) => {
    const { id } = params;
    return HttpResponse.json({
      gameId: Number(id),
      gameStatus: 'active',
      turnCount: 1,
      playerRobot: {
        id: 'p1',
        name: 'Alpha',
        team: 'PLAYER',
        position: { x: 1, y: 1 },
        facing: 0,
        coins: 0,
        color: 'blue',
      },
      enemies: [],
      walls: [],
      coins: [],
      hazards: [],
      phase: 'PROGRAMMING',
      turn: 'PLAYER',
    });
  }),

  // Submit Moves
  http.post(`${API_BASE_URL}/submit-moves`, () => {
    return HttpResponse.json({
      success: true,
      turnExecuted: false,
    });
  }),

  // Check Survey Status
  http.get(`${API_BASE_URL}/check-survey-status`, () => {
    return HttpResponse.json({
      completed: true,
    });
  }),
  
  // Profile Stats
  http.get(`${API_BASE_URL}/get-profile-stats`, () => {
    return HttpResponse.json({
      gamesPlayed: 10,
      wins: 5,
      coinsCollected: 100,
    });
  }),

  // Notifications
  http.get(`${API_BASE_URL}/get-notifications`, () => {
    return HttpResponse.json([]);
  }),
];
