import { Activity, Team, User, Workout } from '../models/index.js';
import mongoose from 'mongoose';

function serviceError(message: string, status: number) {
  return Object.assign(new Error(message), { status });
}

function serializeActivity(activity: {
  _id?: unknown;
  user: unknown;
  team: unknown;
  type: string;
  minutes: number;
  points: number;
  occurredAt: Date;
}) {
  return {
    _id: activity._id?.toString(),
    user: activity.user.toString(),
    team: activity.team.toString(),
    type: activity.type,
    minutes: activity.minutes,
    points: activity.points,
    occurredAt: activity.occurredAt.toISOString(),
  };
}

export async function listActivities() {
  const activities = await Activity.find().lean();
  return activities.map((activity) => serializeActivity(activity));
}

export async function createActivity(input: unknown) {
  if (!input || typeof input !== 'object') {
    throw serviceError('Activity input is required', 400);
  }

  const { userId, teamId, type, minutes } = input as {
    userId?: unknown;
    teamId?: unknown;
    type?: unknown;
    minutes?: unknown;
  };

  if (
    typeof userId !== 'string'
    || typeof teamId !== 'string'
    || typeof type !== 'string'
    || type.trim().length === 0
    || typeof minutes !== 'number'
    || !Number.isFinite(minutes)
    || minutes <= 0
  ) {
    throw serviceError('A valid userId, teamId, type, and positive minutes are required', 400);
  }

  if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(teamId)) {
    throw serviceError('Activity references must be well-formed ObjectIds', 400);
  }

  const [user, team] = await Promise.all([
    User.findById(userId).lean(),
    Team.findById(teamId).lean(),
  ]);
  if (!user) throw serviceError('User not found', 404);
  if (!team) throw serviceError('Team not found', 404);

  const activity = await Activity.create({
    user: user._id,
    team: team._id,
    type: type.trim(),
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });

  return serializeActivity(activity.toObject());
}

export async function listTeams() {
  const teams = await Team.find().lean();
  return teams.map((team) => ({
    ...team,
    _id: team._id.toString(),
    members: team.members.map((member) => member.toString()),
  }));
}

export async function createTeam(input: unknown) {
  if (!input || typeof input !== 'object') {
    throw serviceError('Team input is required', 400);
  }

  const { name, mascot, members } = input as {
    name?: unknown;
    mascot?: unknown;
    members?: unknown;
  };

  if (typeof name !== 'string' || name.trim().length === 0) {
    throw serviceError('A team name is required', 400);
  }
  if (typeof mascot !== 'string' || mascot.trim().length === 0) {
    throw serviceError('A team mascot is required', 400);
  }
  if (members !== undefined && !Array.isArray(members)) {
    throw serviceError('Team members must be an array of user IDs', 400);
  }

  const memberIds = members as unknown[] | undefined;
  if (memberIds?.some((memberId) => typeof memberId !== 'string' || !mongoose.isValidObjectId(memberId))) {
    throw serviceError('Team member IDs must be well-formed ObjectIds', 400);
  }

  const validMemberIds = (memberIds ?? []) as string[];
  const existingMembers = validMemberIds.length > 0
    ? await User.find({ _id: { $in: validMemberIds } }).select('_id').lean()
    : [];
  if (existingMembers.length !== new Set(validMemberIds).size) {
    throw serviceError('One or more team members were not found', 404);
  }

  const team = await Team.create({
    name: name.trim(),
    mascot: mascot.trim(),
    members: existingMembers.map((member) => member._id),
  });
  const teamObject = team.toObject();
  return {
    ...teamObject,
    _id: teamObject._id.toString(),
    members: teamObject.members.map((member) => member.toString()),
  };
}

export async function getLeaderboard() {
  const totals = await Activity.aggregate([
    {
      $group: {
        _id: '$team',
        totalPoints: { $sum: '$points' },
      },
    },
    { $sort: { totalPoints: -1, _id: 1 } },
  ]);

  if (totals.length === 0) return [];

  const teams = await Team.find(
    { _id: { $in: totals.map((entry) => entry._id) } },
    { name: 1 },
  ).lean();
  const teamNames = new Map(teams.map((team) => [team._id.toString(), team.name]));

  return totals
    .map((entry, index) => ({
      teamName: teamNames.get(entry._id.toString()),
      totalPoints: entry.totalPoints,
      rank: index + 1,
    }))
    .filter((entry) => entry.teamName !== undefined);
}

export async function suggestWorkouts(userEmail: string) {
  let email: string;
  try {
    email = decodeURIComponent(userEmail).trim().toLowerCase();
  } catch {
    throw serviceError('A valid user email is required', 400);
  }

  const user = await User.findOne({ email }).lean();
  if (!user) throw serviceError('User not found', 404);

  const recentActivities = await Activity.find({ user: user._id })
    .sort({ occurredAt: -1 })
    .lean();
  const activityFocuses = recentActivities.map((activity) => {
    switch (activity.type.toLowerCase()) {
      case 'run':
        return 'endurance';
      case 'cycle':
        return 'endurance';
      case 'strength':
        return 'strength';
      case 'walk':
        return 'mobility';
      default:
        return activity.type.toLowerCase();
    }
  });

  const goal = user.fitnessGoal?.toLowerCase();
  const preferredFocus = activityFocuses[0] ?? goal;
  const workouts = await Workout.find().lean();

  return workouts
    .map((workout) => {
      const focus = workout.focus.toLowerCase();
      const matchesGoal = goal !== undefined && focus === goal;
      const recentActivityFocus = activityFocuses.findIndex((activityFocus) => activityFocus === focus);
      const score = (recentActivityFocus >= 0 ? 10 - recentActivityFocus : 0)
        + (matchesGoal ? 5 : 0);

      let reason: string;
      if (recentActivityFocus >= 0) {
        const recentActivity = recentActivities[recentActivityFocus];
        reason = `Matches your recent ${recentActivity.type} activity and ${focus} focus`;
      } else if (matchesGoal) {
        reason = `Matches your ${goal} fitness goal`;
      } else {
        reason = 'General fitness activity';
      }

      return {
        ...workout,
        _id: workout._id.toString(),
        reason,
        preferred: focus === preferredFocus,
        score,
      };
    })
    .sort((left, right) => right.score - left.score)
    .map(({ preferred: _preferred, score: _score, ...workout }) => workout);
}

export { User };
