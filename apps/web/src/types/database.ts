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
      event_seats: {
        Row: {
          created_at: string;
          event_id: string;
          is_blocked: boolean;
          price_tier_id: string;
          seat_id: string;
          status: string;
          venue_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          event_id: string;
          is_blocked?: boolean;
          price_tier_id: string;
          seat_id: string;
          status?: string;
          venue_id: string;
        };
        Update: {
          created_at?: string;
          event_id?: string;
          is_blocked?: boolean;
          price_tier_id?: string;
          seat_id?: string;
          status?: string;
          venue_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "event_seats_event_id_venue_id_fkey";
            columns: ["event_id", "venue_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id", "venue_id"];
          },
          {
            foreignKeyName: "event_seats_price_tier_id_event_id_fkey";
            columns: ["price_tier_id", "event_id"];
            isOneToOne: false;
            referencedRelation: "price_tiers";
            referencedColumns: ["id", "event_id"];
          },
          {
            foreignKeyName: "event_seats_seat_id_venue_id_fkey";
            columns: ["seat_id", "venue_id"];
            isOneToOne: false;
            referencedRelation: "seats";
            referencedColumns: ["id", "venue_id"];
          },
        ];
      };
      events: {
        Row: {
          banner_url: string | null;
          category: string;
          created_at: string;
          currency: string;
          description: string;
          ends_at: string;
          featured: boolean;
          id: string;
          organizer_id: string;
          poster: string;
          published_at: string | null;
          slug: string;
          starts_at: string;
          status: string;
          subtitle: string;
          title: string;
          updated_at: string;
          venue_id: string;
        };
        ComputedFields: never;
        Insert: {
          banner_url?: string | null;
          category: string;
          created_at?: string;
          currency?: string;
          description?: string;
          ends_at: string;
          featured?: boolean;
          id?: string;
          organizer_id: string;
          poster?: string;
          published_at?: string | null;
          slug: string;
          starts_at: string;
          status?: string;
          subtitle?: string;
          title: string;
          updated_at?: string;
          venue_id: string;
        };
        Update: {
          banner_url?: string | null;
          category?: string;
          created_at?: string;
          currency?: string;
          description?: string;
          ends_at?: string;
          featured?: boolean;
          id?: string;
          organizer_id?: string;
          poster?: string;
          published_at?: string | null;
          slug?: string;
          starts_at?: string;
          status?: string;
          subtitle?: string;
          title?: string;
          updated_at?: string;
          venue_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "events_organizer_id_fkey";
            columns: ["organizer_id"];
            isOneToOne: false;
            referencedRelation: "organizers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_venue_id_organizer_id_fkey";
            columns: ["venue_id", "organizer_id"];
            isOneToOne: false;
            referencedRelation: "venues";
            referencedColumns: ["id", "organizer_id"];
          },
        ];
      };
      organizer_members: {
        Row: {
          created_at: string;
          organizer_id: string;
          role: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          organizer_id: string;
          role: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          organizer_id?: string;
          role?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organizer_members_organizer_id_fkey";
            columns: ["organizer_id"];
            isOneToOne: false;
            referencedRelation: "organizers";
            referencedColumns: ["id"];
          },
        ];
      };
      organizers: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          name: string;
          owner_user_id: string;
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string;
          id?: string;
          name: string;
          owner_user_id: string;
          slug: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          name?: string;
          owner_user_id?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      price_tiers: {
        Row: {
          created_at: string;
          event_id: string;
          id: string;
          name: string;
          price_minor: number;
          section_id: string | null;
          updated_at: string;
          venue_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          event_id: string;
          id?: string;
          name: string;
          price_minor: number;
          section_id?: string | null;
          updated_at?: string;
          venue_id: string;
        };
        Update: {
          created_at?: string;
          event_id?: string;
          id?: string;
          name?: string;
          price_minor?: number;
          section_id?: string | null;
          updated_at?: string;
          venue_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "price_tiers_event_id_venue_id_fkey";
            columns: ["event_id", "venue_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id", "venue_id"];
          },
          {
            foreignKeyName: "price_tiers_section_id_venue_id_fkey";
            columns: ["section_id", "venue_id"];
            isOneToOne: false;
            referencedRelation: "venue_sections";
            referencedColumns: ["id", "venue_id"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          id: string;
          name: string;
          role: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          id: string;
          name?: string;
          role?: string;
          updated_at?: string;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
          role?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      seats: {
        Row: {
          created_at: string;
          id: string;
          is_accessible: boolean;
          row_label: string;
          seat_number: string;
          section_id: string;
          venue_id: string;
          x_position: number;
          y_position: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_accessible?: boolean;
          row_label: string;
          seat_number: string;
          section_id: string;
          venue_id: string;
          x_position?: number;
          y_position?: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_accessible?: boolean;
          row_label?: string;
          seat_number?: string;
          section_id?: string;
          venue_id?: string;
          x_position?: number;
          y_position?: number;
        };
        Relationships: [
          {
            foreignKeyName: "seats_section_id_venue_id_fkey";
            columns: ["section_id", "venue_id"];
            isOneToOne: false;
            referencedRelation: "venue_sections";
            referencedColumns: ["id", "venue_id"];
          },
        ];
      };
      venue_sections: {
        Row: {
          created_at: string;
          id: string;
          layout_data: Json | null;
          name: string;
          section_code: string;
          sort_order: number;
          venue_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          layout_data?: Json | null;
          name: string;
          section_code: string;
          sort_order?: number;
          venue_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          layout_data?: Json | null;
          name?: string;
          section_code?: string;
          sort_order?: number;
          venue_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "venue_sections_venue_id_fkey";
            columns: ["venue_id"];
            isOneToOne: false;
            referencedRelation: "venues";
            referencedColumns: ["id"];
          },
        ];
      };
      venues: {
        Row: {
          address: string;
          capacity: number;
          city: string;
          country: string;
          created_at: string;
          description: string;
          id: string;
          name: string;
          organizer_id: string;
          slug: string;
          status: string;
          timezone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address: string;
          capacity: number;
          city: string;
          country?: string;
          created_at?: string;
          description?: string;
          id?: string;
          name: string;
          organizer_id: string;
          slug: string;
          status?: string;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          address?: string;
          capacity?: number;
          city?: string;
          country?: string;
          created_at?: string;
          description?: string;
          id?: string;
          name?: string;
          organizer_id?: string;
          slug?: string;
          status?: string;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "venues_organizer_id_fkey";
            columns: ["organizer_id"];
            isOneToOne: false;
            referencedRelation: "organizers";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      seat_availability: {
        Row: {
          event_id: string;
          is_blocked: boolean;
          price_tier_id: string;
          seat_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          event_id?: string | null;
          is_blocked?: boolean | null;
          price_tier_id?: string | null;
          seat_id?: string | null;
          status?: string | null;
        };
        Update: {
          event_id?: string | null;
          is_blocked?: boolean | null;
          price_tier_id?: string | null;
          seat_id?: string | null;
          status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "event_seats_price_tier_id_event_id_fkey";
            columns: ["price_tier_id", "event_id"];
            isOneToOne: false;
            referencedRelation: "price_tiers";
            referencedColumns: ["id", "event_id"];
          },
        ];
      };
    };
    Functions: {
      create_organizer: {
        Args: { p_description?: string; p_name: string; p_slug: string };
        Returns: string;
      };
      set_organizer_member: {
        Args: { p_organizer_id: string; p_role: string; p_user_id: string };
        Returns: undefined;
      };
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
