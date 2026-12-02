import type { CommunityPostSummary } from '@/features/community/types';
import type { RecentReview } from '@/features/reviews/types';
import type { PlayerSummary } from '@/features/players/types';
import type { SavedSquad } from '@/features/squad/types';

export interface MyProfile {
  userId: number;
  email: string | null;
  displayName: string;
  admin: boolean;
  level: number;
  experience: number;
  levelExperience: number;
  nextLevelExperience: number;
  postCount: number;
  commentCount: number;
  reviewCount: number;
  receivedLikes: number;
  nicknameChangeRequired: boolean;
  nicknameChangeAvailable: boolean;
  nicknameChangedAt: string | null;
  nextNicknameChangeAt: string | null;
}

export type MyPost = CommunityPostSummary;
export type BookmarkedPost = CommunityPostSummary;
export type MyReview = RecentReview;
export type FavoritePlayer = PlayerSummary;

export interface FavoriteStatus {
  favorite: boolean;
  count: number;
  max: number;
}

export interface PublicProfile {
  commentCount: number;
  displayName: string;
  level: number;
  postCount: number;
  posts: CommunityPostSummary[];
  receivedLikes: number;
  reviewCount: number;
  reviews: RecentReview[];
  squads: SavedSquad[];
  userId: number;
}

export interface Coupon {
  id: number;
  title: string;
  code: string;
  description: string | null;
  expiresAt: string | null;
  createdAt: string;
}
