export type UserKind = "agency" | "client";
export type AgencyRole = "admin" | "member";
export type Platform = "instagram" | "facebook" | "tiktok";
export type MediaType = "photo" | "video";
export type ContentStatus =
  | "draft"
  | "pending_review"
  | "changes_requested"
  | "approved"
  | "published";

export type Profile = {
  id: string;
  full_name: string;
  kind: UserKind;
  agency_role: AgencyRole | null;
  created_at: string;
};

export type Client = {
  id: string;
  name: string;
  logo_url: string | null;
  created_by: string | null;
  created_at: string;
};

export type ClientMember = {
  client_id: string;
  profile_id: string;
  created_at: string;
};

export type ContentItem = {
  id: string;
  client_id: string;
  title: string | null;
  caption: string;
  media_type: MediaType;
  media_path: string;
  platforms: Platform[];
  scheduled_at: string;
  status: ContentStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ContentComment = {
  id: string;
  content_id: string;
  author_id: string;
  body: string;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: Partial<Profile> & Pick<Profile, "id" | "full_name" | "kind">;
        Update: Partial<Profile>;
        Relationships: [];
      };
      clients: {
        Row: Client;
        Insert: Partial<Client> & Pick<Client, "name">;
        Update: Partial<Client>;
        Relationships: [];
      };
      client_members: {
        Row: ClientMember;
        Insert: Partial<ClientMember> & Pick<ClientMember, "client_id" | "profile_id">;
        Update: Partial<ClientMember>;
        Relationships: [];
      };
      content_items: {
        Row: ContentItem;
        Insert: Partial<ContentItem> &
          Pick<ContentItem, "client_id" | "media_type" | "media_path" | "scheduled_at">;
        Update: Partial<ContentItem>;
        Relationships: [];
      };
      content_comments: {
        Row: ContentComment;
        Insert: Partial<ContentComment> & Pick<ContentComment, "content_id" | "author_id" | "body">;
        Update: Partial<ContentComment>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      set_content_status: {
        Args: {
          p_content_id: string;
          p_new_status: ContentStatus;
          p_comment?: string | null;
        };
        Returns: ContentItem;
      };
      is_agency: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      is_agency_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      is_client_member: {
        Args: { target_client_id: string };
        Returns: boolean;
      };
    };
    Enums: {
      user_kind: UserKind;
      agency_role: AgencyRole;
      platform: Platform;
      media_type: MediaType;
      content_status: ContentStatus;
    };
  };
};
