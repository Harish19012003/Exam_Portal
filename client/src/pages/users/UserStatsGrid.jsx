/**
 * UserStatsGrid.jsx
 * Four summary stat cards shown below the action bar when stats are toggled on.
 */
import React from 'react';
import { Users, Crown, Shield, ShieldCheck } from 'lucide-react';

export const UserStatsGrid = ({ totalUsers, superAdminCount, adminCount, twoFaEnabledCount }) => (
  <div className="users-stats-grid">
    <div className="stat-card">
      <div className="stat-icon total">
        <Users size={20} />
      </div>
      <div className="stat-info">
        <span className="stat-label">Total Accounts</span>
        <span className="stat-value">{totalUsers}</span>
      </div>
    </div>

    <div className="stat-card">
      <div className="stat-icon super">
        <Crown size={20} />
      </div>
      <div className="stat-info">
        <span className="stat-label">Super Admins</span>
        <span className="stat-value">{superAdminCount}</span>
      </div>
    </div>

    <div className="stat-card">
      <div className="stat-icon admin">
        <Shield size={20} />
      </div>
      <div className="stat-info">
        <span className="stat-label">Admins</span>
        <span className="stat-value">{adminCount}</span>
      </div>
    </div>

    <div className="stat-card">
      <div className="stat-icon twofa">
        <ShieldCheck size={20} />
      </div>
      <div className="stat-info">
        <span className="stat-label">2FA Protected</span>
        <span className="stat-value">{twoFaEnabledCount}</span>
      </div>
    </div>
  </div>
);
