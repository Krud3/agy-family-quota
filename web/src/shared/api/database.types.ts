export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      devices: {
        Row: {
          created_at: string;
          id: string;
          key_hash: string;
          member_id: string;
          name: string;
          revoked_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          key_hash: string;
          member_id: string;
          name: string;
          revoked_at?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          key_hash?: string;
          member_id?: string;
          name?: string;
          revoked_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "devices_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "devices_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "month_members";
            referencedColumns: ["member_id"];
          },
          {
            foreignKeyName: "devices_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "week_shares";
            referencedColumns: ["member_id"];
          },
        ];
      };
      gifts: {
        Row: {
          answered_at: string | null;
          created_at: string;
          giver_id: string;
          id: string;
          points: number;
          requester_id: string;
          status: string;
          week_id: string;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          created_at?: string;
          giver_id: string;
          id?: string;
          points: number;
          requester_id: string;
          status?: string;
          week_id: string;
        };
        Update: {
          answered_at?: string | null;
          created_at?: string;
          giver_id?: string;
          id?: string;
          points?: number;
          requester_id?: string;
          status?: string;
          week_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gifts_giver_id_fkey";
            columns: ["giver_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gifts_giver_id_fkey";
            columns: ["giver_id"];
            isOneToOne: false;
            referencedRelation: "month_members";
            referencedColumns: ["member_id"];
          },
          {
            foreignKeyName: "gifts_giver_id_fkey";
            columns: ["giver_id"];
            isOneToOne: false;
            referencedRelation: "week_shares";
            referencedColumns: ["member_id"];
          },
          {
            foreignKeyName: "gifts_requester_id_fkey";
            columns: ["requester_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gifts_requester_id_fkey";
            columns: ["requester_id"];
            isOneToOne: false;
            referencedRelation: "month_members";
            referencedColumns: ["member_id"];
          },
          {
            foreignKeyName: "gifts_requester_id_fkey";
            columns: ["requester_id"];
            isOneToOne: false;
            referencedRelation: "week_shares";
            referencedColumns: ["member_id"];
          },
          {
            foreignKeyName: "gifts_week_id_fkey";
            columns: ["week_id"];
            isOneToOne: false;
            referencedRelation: "quota_weeks";
            referencedColumns: ["id"];
          },
        ];
      };
      members: {
        Row: {
          active: boolean;
          email: string;
          id: string;
          name: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          email: string;
          id?: string;
          name: string;
          user_id?: string | null;
        };
        Update: {
          active?: boolean;
          email?: string;
          id?: string;
          name?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      model_prices: {
        Row: {
          cached: number;
          input: number;
          output: number;
          prefix: string;
          quota_group: string;
        };
        ComputedFields: never;
        Insert: {
          cached: number;
          input: number;
          output: number;
          prefix: string;
          quota_group: string;
        };
        Update: {
          cached?: number;
          input?: number;
          output?: number;
          prefix?: string;
          quota_group?: string;
        };
        Relationships: [];
      };
      quota_snapshots: {
        Row: {
          device_id: string;
          quota_group: string;
          quota_window: string;
          read_at: string;
          remaining: number;
          resets_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          device_id: string;
          quota_group: string;
          quota_window: string;
          read_at: string;
          remaining: number;
          resets_at?: string | null;
        };
        Update: {
          device_id?: string;
          quota_group?: string;
          quota_window?: string;
          read_at?: string;
          remaining?: number;
          resets_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "quota_snapshots_device_id_fkey";
            columns: ["device_id"];
            isOneToOne: false;
            referencedRelation: "devices";
            referencedColumns: ["id"];
          },
        ];
      };
      quota_weeks: {
        Row: {
          ends_at: string;
          id: string;
          quota_group: string;
          starts_at: string;
        };
        ComputedFields: never;
        Insert: {
          ends_at: string;
          id?: string;
          quota_group: string;
          starts_at: string;
        };
        Update: {
          ends_at?: string;
          id?: string;
          quota_group?: string;
          starts_at?: string;
        };
        Relationships: [];
      };
      reports: {
        Row: {
          device_id: string;
          report_id: string;
        };
        ComputedFields: never;
        Insert: {
          device_id: string;
          report_id: string;
        };
        Update: {
          device_id?: string;
          report_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reports_device_id_fkey";
            columns: ["device_id"];
            isOneToOne: false;
            referencedRelation: "devices";
            referencedColumns: ["id"];
          },
        ];
      };
      usage: {
        Row: {
          cached_tokens: number;
          device_id: string;
          input_tokens: number;
          model: string;
          output_tokens: number;
          position: number;
          report_id: string;
          used_at: string;
        };
        ComputedFields: never;
        Insert: {
          cached_tokens: number;
          device_id: string;
          input_tokens: number;
          model: string;
          output_tokens: number;
          position: number;
          report_id: string;
          used_at: string;
        };
        Update: {
          cached_tokens?: number;
          device_id?: string;
          input_tokens?: number;
          model?: string;
          output_tokens?: number;
          position?: number;
          report_id?: string;
          used_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "usage_device_id_report_id_fkey";
            columns: ["device_id", "report_id"];
            isOneToOne: false;
            referencedRelation: "reports";
            referencedColumns: ["device_id", "report_id"];
          },
        ];
      };
      warnings: {
        Row: {
          created_at: string;
          kind: string;
          member_id: string;
          report_id: string | null;
          week_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          kind: string;
          member_id: string;
          report_id?: string | null;
          week_id: string;
        };
        Update: {
          created_at?: string;
          kind?: string;
          member_id?: string;
          report_id?: string | null;
          week_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "warnings_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "warnings_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "month_members";
            referencedColumns: ["member_id"];
          },
          {
            foreignKeyName: "warnings_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "week_shares";
            referencedColumns: ["member_id"];
          },
          {
            foreignKeyName: "warnings_week_id_fkey";
            columns: ["week_id"];
            isOneToOne: false;
            referencedRelation: "quota_weeks";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      month_members: {
        Row: {
          cost_share: number;
          member_id: string;
          month: string | null;
          name: string;
          points_given: number;
          points_received: number;
        };
        ComputedFields: never;
        Relationships: [];
      };
      month_verdicts: {
        Row: {
          month: string | null;
          verdict: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      month_weeks: {
        Row: {
          month: string | null;
          peak_used: number | null;
          quota_group: string;
          weeks: number;
          weeks_at_limit: number;
        };
        ComputedFields: never;
        Relationships: [];
      };
      quota_status: {
        Row: {
          quota_group: string;
          quota_window: string;
          read_at: string;
          remaining: number | null;
          resets_at: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      unpriced_models: {
        Row: {
          model: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      usage_costs: {
        Row: {
          cost: number | null;
          device_id: string;
          member_id: string;
          model: string;
          quota_group: string | null;
          used_at: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "devices_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "devices_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "month_members";
            referencedColumns: ["member_id"];
          },
          {
            foreignKeyName: "devices_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "week_shares";
            referencedColumns: ["member_id"];
          },
        ];
      };
      week_shares: {
        Row: {
          ends_at: string;
          given: number | null;
          member_id: string;
          name: string;
          quota_group: string;
          received: number | null;
          share: number | null;
          state: string | null;
          used: number;
          week_id: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      answer_gift: {
        Args: { accept: boolean; gift_id: string };
        Returns: undefined;
      };
      cancel_gift: { Args: { gift_id: string }; Returns: undefined };
      create_device: {
        Args: { name: string };
        Returns: {
          device_id: string;
          device_key: string;
        }[];
      };
      report_usage: {
        Args: { device_key: string; report: Json };
        Returns: Json;
      };
      request_gift: {
        Args: { giver_id: string; points: number; quota_group: string };
        Returns: string;
      };
      revoke_device: { Args: { device_id: string }; Returns: undefined };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
