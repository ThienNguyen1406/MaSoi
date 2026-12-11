'use client';
import Link from 'next/link';
import { Shell } from '@/components/Shell';
import { useMe } from '@/lib/useMe';
import { Rewards } from '../wallet/Rewards';

export default function MissionsPage() {
  const me = useMe();
  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED';

  if (me === undefined) return <Shell><p className="muted">Đang tải…</p></Shell>;
  if (!me) {
    return (
      <Shell>
        <h1>Nhiệm vụ & thành tựu</h1>
        <p><Link href="/login/?next=/missions/">Đăng nhập</Link> để theo dõi tiến độ và nhận xu.</p>
      </Shell>
    );
  }
  if (!member) {
    return (
      <Shell>
        <h1>Nhiệm vụ</h1>
        <p className="muted">Nâng cấp tài khoản để nhận nhiệm vụ hằng ngày và thành tựu.</p>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1>Nhiệm vụ & thành tựu</h1>
      <p className="page-lead">Hoàn thành mục tiêu chơi game để nhận xu — tiến độ tính từ các ván đã kết thúc.</p>
      <div className="narrow" style={{ maxWidth: 560 }}>
        <Rewards onClaimed={() => {}} />
        <p className="muted small" style={{ marginTop: 20 }}>
          Số dư và điểm danh nằm trong <Link href="/wallet/">Ví xu</Link>.
        </p>
      </div>
    </Shell>
  );
}