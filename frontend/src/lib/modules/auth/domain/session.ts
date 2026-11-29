export interface Identity {
  id: string;
  username: string;
}

export interface AccessToken {
  access_token: string;
  expires_in: number;
  token_type: 'bearer';
}

export interface SessionPort {
  issue(username: string, password: string): Promise<AccessToken>;
  identify(token: string): Promise<Identity>;
}
