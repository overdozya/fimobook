import type { SquadEntry } from '@/features/squad/types';
import type { PlayerSummary } from '@/features/players/types';

export type CommunityCategory = 'ALL' | 'FREE' | 'QUESTION';
export type CommunitySort = 'latest' | 'daily' | 'popular' | 'weekly';
export type CommunityReportReason = 'ABUSE' | 'HATE' | 'ILLEGAL' | 'OTHER' | 'SPAM' | 'THREAT_PRIVACY';

export interface ReportResult {
  reported: boolean;
  reportCount?: number;
  hidden?: boolean;
}

export interface CommunityPostSummary {
  id: number;
  category: Exclude<CommunityCategory, 'ALL'>;
  title: string;
  authorName: string;
  authorLevel: number;
  viewCount: number;
  likes: number;
  commentCount: number;
  hasSquad: boolean;
  hasPoll: boolean;
  createdAt: string;
}

export interface CommunityPollOption {
  id: number;
  optionOrder: number;
  label: string;
  cid?: number;
  votes: number;
  player?: PlayerSummary;
}

export interface CommunityPoll {
  postId: number;
  totalVotes: number;
  selectedOptionId?: number;
  options: CommunityPollOption[];
}

export interface FeaturedCommunityPoll {
  category: Exclude<CommunityCategory, 'ALL'>;
  postId: number;
  title: string;
  likes: number;
  totalVotes: number;
  options: CommunityPollOption[];
}

export interface CommunityPostDetail extends CommunityPostSummary {
  userId: number;
  content: string;
  formationId?: string;
  updatedAt: string;
}

export interface CommunityComment {
  id: number;
  userId: number;
  authorName: string;
  authorLevel: number;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityPostResponse {
  post: CommunityPostDetail;
  squad: SquadEntry[];
  poll?: CommunityPoll;
}

export interface CreateCommunityPostInput {
  category: Exclude<CommunityCategory, 'ALL'>;
  title: string;
  content: string;
  formationId?: string;
  squad?: SquadEntry[];
  poll?: { options: { cid: number; label: string }[] };
}
