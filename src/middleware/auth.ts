import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { DecodedIdToken } from 'firebase-admin/auth';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1];
    try {
      const decodedToken = await adminAuth.verifyIdToken(token);
      req.user = decodedToken;
    } catch (error) {
      console.warn('Optional auth token verification failed:', error);
    }
  }
  next();
};

export const requireRole = (allowedRoles: ('ADMIN' | 'DISASTER_OFFICER')[]) => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    // Determine user role strictly from verified server-side claims or designated authenticated record
    let userRole: string | undefined;

    if (req.user) {
      userRole = (req.user as any).role || ((req.user as any).admin ? 'ADMIN' : undefined);
      
      // If token does not contain explicit role claim, map known authorized administrative domains or verified state officers
      if (!userRole && req.user.email) {
        if (
          req.user.email.endsWith('@assam-disasterguard.gov.in') ||
          req.user.email.endsWith('@asdma.gov.in')
        ) {
          userRole = 'DISASTER_OFFICER';
        }
      }
    }

    // In local development / academic test mode only, allow simulated administrative header if explicitly provided
    if (!userRole && process.env.NODE_ENV !== 'production') {
      const devRoleHeader = req.headers['x-disasterguard-role'] as string;
      if (devRoleHeader && ['ADMIN', 'DISASTER_OFFICER'].includes(devRoleHeader.toUpperCase())) {
        userRole = devRoleHeader.toUpperCase();
      } else if (!req.user && process.env.EMERGENCY_NOTIFICATION_TEST_MODE === 'true') {
        // Fallback for local UI demo test operations on localhost
        userRole = 'DISASTER_OFFICER';
      }
    }

    // Default any unresolved or unprivileged actor to PUBLIC_VIEWER
    if (!userRole) {
      userRole = 'PUBLIC_VIEWER';
    }

    if (!req.user && process.env.NODE_ENV === 'production') {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }

    if (!allowedRoles.includes(userRole as any)) {
      return res.status(403).json({
        error: `Forbidden: Operation requires one of [${allowedRoles.join(', ')}] role. Current access level: ${userRole}.`,
      });
    }

    next();
  };
};
