/** Werewolf role data, no dependencies (imported by the web board too). Wording adapted from the Ma Sói handbook. */
export type Role = 'WOLF' | 'VILLAGER' | 'SEER' | 'GUARD' | 'WITCH';
export type Team = 'WOLF' | 'VILLAGE';

export const ROLE_INFO: Record<Role, { name: string; team: Team; description: string }> = {
  WOLF: {
    name: 'Sói',
    team: 'WOLF',
    description: 'Mỗi đêm cùng bầy Sói chọn 1 người để cắn (cần quá nửa số Sói còn sống đồng ý). Phe Sói thắng khi số Sói còn sống ≥ số người còn lại.',
  },
  VILLAGER: {
    name: 'Dân làng',
    team: 'VILLAGE',
    description: 'Không có chức năng ban đêm. Ban ngày thảo luận và vote treo cổ người bạn nghi là Sói.',
  },
  SEER: {
    name: 'Tiên tri',
    team: 'VILLAGE',
    description: 'Mỗi đêm “soi” 1 người để biết họ thuộc phe Sói hay phe Dân.',
  },
  GUARD: {
    name: 'Bảo vệ',
    team: 'VILLAGE',
    description: 'Mỗi đêm bảo vệ 1 người không bị Sói cắn. Được bảo vệ bản thân, không thể chọn 1 người 2 đêm liên tiếp.',
  },
  WITCH: {
    name: 'Phù thủy',
    team: 'VILLAGE',
    description: 'Có 2 bình phép, mỗi bình dùng 1 lần cả trận: bình cứu (cứu người bị Sói cắn đêm đó) và bình độc (giết 1 người bất kỳ).',
  },
};

export const TEAM_NAME: Record<Team, string> = { WOLF: 'Phe Sói', VILLAGE: 'Phe Dân' };
