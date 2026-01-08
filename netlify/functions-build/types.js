"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CommandType = exports.Direction = exports.Team = exports.GameState = void 0;
var GameState;
(function (GameState) {
    GameState["MENU"] = "MENU";
    GameState["BATTLE"] = "BATTLE";
    GameState["GAMEOVER"] = "GAMEOVER";
})(GameState || (exports.GameState = GameState = {}));
var Team;
(function (Team) {
    Team["PLAYER"] = "PLAYER";
    Team["ENEMY"] = "ENEMY";
})(Team || (exports.Team = Team = {}));
var Direction;
(function (Direction) {
    Direction[Direction["NORTH"] = 0] = "NORTH";
    Direction[Direction["EAST"] = 1] = "EAST";
    Direction[Direction["SOUTH"] = 2] = "SOUTH";
    Direction[Direction["WEST"] = 3] = "WEST";
})(Direction || (exports.Direction = Direction = {}));
var CommandType;
(function (CommandType) {
    CommandType["MOVE_FORWARD"] = "MOVE_FORWARD";
    CommandType["TURN_LEFT"] = "TURN_LEFT";
    CommandType["TURN_RIGHT"] = "TURN_RIGHT";
    CommandType["STAY"] = "STAY";
})(CommandType || (exports.CommandType = CommandType = {}));
