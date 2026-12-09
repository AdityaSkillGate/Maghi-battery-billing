import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency } from '../../utils/formatCurrency';
import { StatusBadge } from '../common/StatusBadge';

export function SalesChart({ weeklyData = [], monthlyData = [], isLive = false }) {
  const [period, setPeriod] = useState('weekly');
  const activeData = period === 'weekly' ? weeklyData : monthlyData;
  const xAxisKey = period === 'weekly' ? 'day' : 'label';

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Sales &amp; Revenue Overview</h2>
          <p className="card-subtitle">
            {period === 'weekly'
              ? 'Daily sales & purchase revenue (Last 7 days)'
              : 'Weekly revenue breakdown (Current month)'}
          </p>
        </div>

        <div className="chart-header-controls">
          <StatusBadge tone={isLive ? 'green' : 'amber'}>
            {isLive ? 'LIVE DATA' : 'LOCAL DATA'}
          </StatusBadge>
          <div className="segmented-group" role="group" aria-label="Chart period filter">
            <button
              type="button"
              onClick={() => setPeriod('weekly')}
              className={`segmented-btn ${period === 'weekly' ? 'active' : ''}`}
            >
              Weekly
            </button>
            <button
              type="button"
              onClick={() => setPeriod('monthly')}
              className={`segmented-btn ${period === 'monthly' ? 'active' : ''}`}
            >
              Monthly
            </button>
          </div>
        </div>
      </div>

      <div className="chart-container-box">
        <ResponsiveContainer width="100%" height={290}>
          <BarChart data={activeData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E4E9F0" vertical={false} />
            <XAxis dataKey={xAxisKey} tick={{ fontSize: 12, fill: '#718096' }} />
            <YAxis tick={{ fontSize: 12, fill: '#718096' }} />
            <Tooltip formatter={(value) => formatCurrency(value)} />
            <Legend />
            <Bar dataKey="sales" name="Sales Revenue (₹)" fill="#172C45" radius={[6, 6, 0, 0]} />
            <Bar dataKey="purchases" name="Purchases (₹)" fill="#16A36A" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
