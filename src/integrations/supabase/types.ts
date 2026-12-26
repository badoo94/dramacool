export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      ad_views: {
        Row: {
          ad_id: string
          completed_at: string | null
          episode_id: string
          id: string
          started_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ad_id: string
          completed_at?: string | null
          episode_id: string
          id?: string
          started_at?: string
          user_id: string
        }
        Update: {
          ad_id?: string
          completed_at?: string | null
          episode_id?: string
          id?: string
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ad_views_ad_id_fkey"
            columns: ["ad_id"]
            isOneToOne: false
            referencedRelation: "ads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ad_views_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
        ]
      }
      ads: {
        Row: {
          clean_seconds: number
          created_at: string
          cta_label: string
          cta_target: string
          cta_type: string
          display_seconds: number
          id: string
          is_active: boolean
          media_type: string
          media_url: string
          title: string
        }
        ComputedFields: never
        Insert: {
          clean_seconds?: number
          created_at?: string
          cta_label?: string
          cta_target: string
          cta_type: string
          display_seconds?: number
          id?: string
          is_active?: boolean
          media_type: string
          media_url: string
          title?: string
        }
        Update: {
          clean_seconds?: number
          created_at?: string
          cta_label?: string
          cta_target?: string
          cta_type?: string
          display_seconds?: number
          id?: string
          is_active?: boolean
          media_type?: string
          media_url?: string
          title?: string
        }
        Relationships: []
      }
      api_keys: {
        Row: {
          api_source: string
          ciphertext: string
          last4: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          api_source: string
          ciphertext: string
          last4?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          api_source?: string
          ciphertext?: string
          last4?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      api_refresh_settings: {
        Row: {
          api_source: string
          auto_enabled: boolean
          auto_started_at: string | null
          import_initial: number
          last_auto_note: string
          last_auto_run_at: string | null
          watch_ahead: number
          watch_percent: number
        }
        ComputedFields: never
        Insert: {
          api_source: string
          auto_enabled?: boolean
          auto_started_at?: string | null
          import_initial?: number
          last_auto_note?: string
          last_auto_run_at?: string | null
          watch_ahead?: number
          watch_percent?: number
        }
        Update: {
          api_source?: string
          auto_enabled?: boolean
          auto_started_at?: string | null
          import_initial?: number
          last_auto_note?: string
          last_auto_run_at?: string | null
          watch_ahead?: number
          watch_percent?: number
        }
        Relationships: []
      }
      apishort_health: {
        Row: {
          http_status: number | null
          limit_count: number | null
          observed_at: string
          remaining_count: number | null
          reset_at: string | null
          scope_id: string
          status: string
          used_count: number | null
        }
        ComputedFields: never
        Insert: {
          http_status?: number | null
          limit_count?: number | null
          observed_at?: string
          remaining_count?: number | null
          reset_at?: string | null
          scope_id: string
          status: string
          used_count?: number | null
        }
        Update: {
          http_status?: number | null
          limit_count?: number | null
          observed_at?: string
          remaining_count?: number | null
          reset_at?: string | null
          scope_id?: string
          status?: string
          used_count?: number | null
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          api_visible: boolean
          app_name: string
          auto_clean_seconds: number
          episode_cost: number
          google_auth_enabled: boolean
          id: number
          logo_url: string
          manual_visible: boolean
          vip_price_label: string
        }
        ComputedFields: never
        Insert: {
          api_visible?: boolean
          app_name?: string
          auto_clean_seconds?: number
          episode_cost?: number
          google_auth_enabled?: boolean
          id?: number
          logo_url?: string
          manual_visible?: boolean
          vip_price_label?: string
        }
        Update: {
          api_visible?: boolean
          app_name?: string
          auto_clean_seconds?: number
          episode_cost?: number
          google_auth_enabled?: boolean
          id?: number
          logo_url?: string
          manual_visible?: boolean
          vip_price_label?: string
        }
        Relationships: []
      }
      cron_hook: {
        Row: {
          id: number
          token: string
          url: string
        }
        ComputedFields: never
        Insert: {
          id: number
          token: string
          url: string
        }
        Update: {
          id?: number
          token?: string
          url?: string
        }
        Relationships: []
      }
      episode_comments: {
        Row: {
          author: string
          body: string
          created_at: string
          episode_id: string
          id: string
          is_default: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          author?: string
          body: string
          created_at?: string
          episode_id: string
          id?: string
          is_default?: boolean
          user_id?: string | null
        }
        Update: {
          author?: string
          body?: string
          created_at?: string
          episode_id?: string
          id?: string
          is_default?: boolean
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "episode_comments_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
        ]
      }
      episode_likes: {
        Row: {
          created_at: string
          episode_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          episode_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_likes_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
        ]
      }
      episode_unlocks: {
        Row: {
          episode_id: string
          method: string
          unlocked_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          episode_id: string
          method?: string
          unlocked_at?: string
          user_id: string
        }
        Update: {
          episode_id?: string
          method?: string
          unlocked_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_unlocks_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
        ]
      }
      episodes: {
        Row: {
          base_likes: number
          comments_enabled: boolean
          created_at: string
          download_enabled: boolean
          id: string
          is_free: boolean
          number: number
          season_id: string | null
          series_id: string
          title: string
          video_expires_at: string | null
          video_refreshed_at: string | null
          video_url: string
        }
        ComputedFields: never
        Insert: {
          base_likes?: number
          comments_enabled?: boolean
          created_at?: string
          download_enabled?: boolean
          id?: string
          is_free?: boolean
          number: number
          season_id?: string | null
          series_id: string
          title?: string
          video_expires_at?: string | null
          video_refreshed_at?: string | null
          video_url?: string
        }
        Update: {
          base_likes?: number
          comments_enabled?: boolean
          created_at?: string
          download_enabled?: boolean
          id?: string
          is_free?: boolean
          number?: number
          season_id?: string | null
          series_id?: string
          title?: string
          video_expires_at?: string | null
          video_refreshed_at?: string | null
          video_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "episodes_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episodes_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "series"
            referencedColumns: ["id"]
          },
        ]
      }
      funnel_day_archives: {
        Row: {
          archived_at: string
          day: string
          scope: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string
          day: string
          scope: string
        }
        Update: {
          archived_at?: string
          day?: string
          scope?: string
        }
        Relationships: []
      }
      funnel_visits: {
        Row: {
          created_at: string
          id: string
          path: string
          premium_at: string | null
          premium_plan_id: string | null
          ref_code: string | null
          referrer_id: string | null
          signed_up_at: string | null
          source: string
          user_id: string | null
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          path?: string
          premium_at?: string | null
          premium_plan_id?: string | null
          ref_code?: string | null
          referrer_id?: string | null
          signed_up_at?: string | null
          source?: string
          user_id?: string | null
          visitor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          path?: string
          premium_at?: string | null
          premium_plan_id?: string | null
          ref_code?: string | null
          referrer_id?: string | null
          signed_up_at?: string | null
          source?: string
          user_id?: string | null
          visitor_id?: string
        }
        Relationships: []
      }
      meta_settings: {
        Row: {
          access_token: string
          ad_account_name: string
          event_name: string
          id: number
          pixel_id: string
          test_code: string
          test_mode: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string
          ad_account_name?: string
          event_name?: string
          id?: number
          pixel_id?: string
          test_code?: string
          test_mode?: boolean
          updated_at?: string
        }
        Update: {
          access_token?: string
          ad_account_name?: string
          event_name?: string
          id?: number
          pixel_id?: string
          test_code?: string
          test_mode?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      plans: {
        Row: {
          benefits: string
          cta_label: string
          days: number
          description: string
          id: string
          is_active: boolean
          name: string
          payment_url: string
          price_label: string
          scope: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          benefits?: string
          cta_label?: string
          days: number
          description?: string
          id: string
          is_active?: boolean
          name: string
          payment_url?: string
          price_label?: string
          scope: string
          sort_order?: number
        }
        Update: {
          benefits?: string
          cta_label?: string
          days?: number
          description?: string
          id?: string
          is_active?: boolean
          name?: string
          payment_url?: string
          price_label?: string
          scope?: string
          sort_order?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          coins: number
          created_at: string
          display_name: string | null
          id: string
          referral_code: string
          referred_by: string | null
          vip_afro_until: string | null
          vip_general_until: string | null
        }
        ComputedFields: never
        Insert: {
          coins?: number
          created_at?: string
          display_name?: string | null
          id: string
          referral_code: string
          referred_by?: string | null
          vip_afro_until?: string | null
          vip_general_until?: string | null
        }
        Update: {
          coins?: number
          created_at?: string
          display_name?: string | null
          id?: string
          referral_code?: string
          referred_by?: string | null
          vip_afro_until?: string | null
          vip_general_until?: string | null
        }
        Relationships: []
      }
      provider_refresh_settings: {
        Row: {
          api_source: string
          auto_ahead: number
          play_ahead: number
          provider: string
          refresh_seconds: number
          updated_at: string
          whole_series: boolean
        }
        ComputedFields: never
        Insert: {
          api_source: string
          auto_ahead?: number
          play_ahead?: number
          provider: string
          refresh_seconds?: number
          updated_at?: string
          whole_series?: boolean
        }
        Update: {
          api_source?: string
          auto_ahead?: number
          play_ahead?: number
          provider?: string
          refresh_seconds?: number
          updated_at?: string
          whole_series?: boolean
        }
        Relationships: []
      }
      referral_settings: {
        Row: {
          coins_enabled: boolean
          coins_per_invite: number
          id: number
          vip_enabled: boolean
          vip_plan_id: string
          vip_threshold: number
        }
        ComputedFields: never
        Insert: {
          coins_enabled?: boolean
          coins_per_invite?: number
          id?: number
          vip_enabled?: boolean
          vip_plan_id?: string
          vip_threshold?: number
        }
        Update: {
          coins_enabled?: boolean
          coins_per_invite?: number
          id?: number
          vip_enabled?: boolean
          vip_plan_id?: string
          vip_threshold?: number
        }
        Relationships: [
          {
            foreignKeyName: "referral_settings_vip_plan_id_fkey"
            columns: ["vip_plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          created_at: string
          id: string
          referred_id: string
          referrer_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          referred_id: string
          referrer_id: string
        }
        Update: {
          created_at?: string
          id?: string
          referred_id?: string
          referrer_id?: string
        }
        Relationships: []
      }
      refresh_episode_failures: {
        Row: {
          episode_number: number
          reason: string
          result_id: string
        }
        ComputedFields: never
        Insert: {
          episode_number: number
          reason?: string
          result_id: string
        }
        Update: {
          episode_number?: number
          reason?: string
          result_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "refresh_episode_failures_result_id_fkey"
            columns: ["result_id"]
            isOneToOne: false
            referencedRelation: "refresh_series_results"
            referencedColumns: ["id"]
          },
        ]
      }
      refresh_series_results: {
        Row: {
          api_source: string
          attempted_at: string
          id: string
          origin: string
          provider: string
          renewed: number
          series_id: string
          series_title: string
          status: string
        }
        ComputedFields: never
        Insert: {
          api_source: string
          attempted_at?: string
          id?: string
          origin: string
          provider?: string
          renewed?: number
          series_id: string
          series_title?: string
          status?: string
        }
        Update: {
          api_source?: string
          attempted_at?: string
          id?: string
          origin?: string
          provider?: string
          renewed?: number
          series_id?: string
          series_title?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "refresh_series_results_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "series"
            referencedColumns: ["id"]
          },
        ]
      }
      seasons: {
        Row: {
          id: string
          number: number
          series_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          number: number
          series_id: string
          title?: string
        }
        Update: {
          id?: string
          number?: number
          series_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "seasons_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "series"
            referencedColumns: ["id"]
          },
        ]
      }
      series: {
        Row: {
          ad_unlock_limit: number | null
          category: string
          created_at: string
          download_enabled: boolean
          episode_count: number
          external_id: string | null
          has_seasons: boolean
          id: string
          is_published: boolean
          language: string | null
          points_unlock_limit: number | null
          poster_url: string
          provider: string | null
          source: string
          synopsis: string
          title: string
        }
        ComputedFields: never
        Insert: {
          ad_unlock_limit?: number | null
          category?: string
          created_at?: string
          download_enabled?: boolean
          episode_count?: number
          external_id?: string | null
          has_seasons?: boolean
          id?: string
          is_published?: boolean
          language?: string | null
          points_unlock_limit?: number | null
          poster_url?: string
          provider?: string | null
          source: string
          synopsis?: string
          title: string
        }
        Update: {
          ad_unlock_limit?: number | null
          category?: string
          created_at?: string
          download_enabled?: boolean
          episode_count?: number
          external_id?: string | null
          has_seasons?: boolean
          id?: string
          is_published?: boolean
          language?: string | null
          points_unlock_limit?: number | null
          poster_url?: string
          provider?: string | null
          source?: string
          synopsis?: string
          title?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      video_refresh_attempts: {
        Row: {
          api_source: string
          attempted_at: string
          episode_id: string | null
          episode_number: number
          error: string
          id: string
          provider: string
          series_id: string | null
          series_title: string
          status: string
        }
        ComputedFields: never
        Insert: {
          api_source: string
          attempted_at?: string
          episode_id?: string | null
          episode_number: number
          error?: string
          id?: string
          provider?: string
          series_id?: string | null
          series_title?: string
          status: string
        }
        Update: {
          api_source?: string
          attempted_at?: string
          episode_id?: string | null
          episode_number?: number
          error?: string
          id?: string
          provider?: string
          series_id?: string | null
          series_title?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_refresh_attempts_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_refresh_attempts_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "series"
            referencedColumns: ["id"]
          },
        ]
      }
      vip_subscriptions: {
        Row: {
          created_at: string
          ends_at: string
          id: string
          plan_id: string
          source: string
          starts_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ends_at: string
          id?: string
          plan_id: string
          source?: string
          starts_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          ends_at?: string
          id?: string
          plan_id?: string
          source?: string
          starts_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vip_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_positions: {
        Row: {
          episode_number: number
          series_id: string
          user_id: string
          watched_at: string
        }
        ComputedFields: never
        Insert: {
          episode_number: number
          series_id: string
          user_id: string
          watched_at?: string
        }
        Update: {
          episode_number?: number
          series_id?: string
          user_id?: string
          watched_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "watch_positions_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "series"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_episode_comment: {
        Args: { _body: string; _episode_id: string }
        Returns: string
      }
      admin_exists: { Args: Record<PropertyKey, never>; Returns: boolean }
      admin_find_users: {
        Args: { _q: string }
        Returns: {
          display_name: string
          email: string
          id: string
          referral_code: string
        }[]
      }
      admin_list_admins: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          email: string
          id: string
        }[]
      }
      admin_set_admin: {
        Args: { _is_admin: boolean; _user_id: string }
        Returns: boolean
      }
      admin_unlock_episodes: {
        Args: { _count: number; _series_id: string; _user_id: string }
        Returns: number
      }
      apply_referral: { Args: { _code: string }; Returns: boolean }
      apply_refresh: {
        Args: {
          _expires_at: string
          _failures: Json
          _links: Json
          _origin: string
          _series_id: string
        }
        Returns: number
      }
      auto_refresh_targets: {
        Args: {
          _api_source: string
          _margin_seconds: number
          _recent_hours: number
          _series_providers: string[]
        }
        Returns: {
          numbers: number[]
          series_id: string
        }[]
      }
      begin_auto_refresh: {
        Args: { _api_source: string; _min_seconds: number }
        Returns: boolean
      }
      claim_first_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      complete_ad_unlock: { Args: { _view_id: string }; Returns: boolean }
      delete_series: { Args: { _series_id: string }; Returns: undefined }
      episode_access: { Args: { _episode_id: string }; Returns: boolean }
      episode_social: { Args: { _episode_id: string }; Returns: Json }
      funnel_days: {
        Args: { _scope: string }
        Returns: {
          archived: boolean
          day: string
          premium: number
          signups: number
          visits: number
        }[]
      }
      funnel_list: {
        Args: { _day?: string; _offset?: number; _scope: string }
        Returns: {
          created_at: string
          id: string
          path: string
          plan_name: string
          premium_at: string
          price_label: string
          ref_code: string
          signed_up_at: string
          source: string
          user_label: string
          visitor_id: string
        }[]
      }
      funnel_scope_ok: { Args: { _scope: string }; Returns: string }
      funnel_set_archived: {
        Args: { _archived: boolean; _day: string; _scope: string }
        Returns: undefined
      }
      funnel_summary: { Args: { _day?: string; _scope: string }; Returns: Json }
      grant_plan: { Args: { _plan_id: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_apishort_series: {
        Args: { _episodes: Json; _series: Json }
        Returns: string
      }
      import_dramaapi_series: {
        Args: { _episodes: Json; _series: Json }
        Returns: string
      }
      link_visitor: { Args: { _visitor: string }; Returns: undefined }
      record_visit: {
        Args: { _path: string; _ref: string; _source: string; _visitor: string }
        Returns: undefined
      }
      save_imported_api_series: {
        Args: { _episodes: Json; _series: Json; _source: string }
        Returns: string
      }
      save_provider_refresh_settings: {
        Args: {
          _api_source: string
          _auto_ahead: number
          _play_ahead: number
          _provider: string
          _seconds: number
          _whole_series: boolean
        }
        Returns: undefined
      }
      series_unlock_status: { Args: { _series_id: string }; Returns: Json }
      series_visible: { Args: { _series_id: string }; Returns: boolean }
      set_provider_refresh_seconds: {
        Args: { _api_source: string; _provider: string; _seconds: number }
        Returns: undefined
      }
      start_ad_unlock: {
        Args: { _episode_id: string }
        Returns: {
          ad_id: string
          clean_seconds: number
          cta_label: string
          cta_target: string
          cta_type: string
          display_seconds: number
          media_type: string
          media_url: string
          title: string
          view_id: string
        }[]
      }
      toggle_episode_like: { Args: { _episode_id: string }; Returns: boolean }
      unlock_episode: { Args: { _episode_id: string }; Returns: number }
      unlock_method_available: {
        Args: { _episode_id: string; _method: string }
        Returns: boolean
      }
      watch_episode_list: {
        Args: { _series_id: string }
        Returns: {
          can_watch: boolean
          download_enabled: boolean
          id: string
          is_free: boolean
          number: number
          season_id: string
          title: string
          video_url: string
        }[]
      }
      watch_episodes: {
        Args: { _series_id: string }
        Returns: {
          download_enabled: boolean
          id: string
          is_free: boolean
          number: number
          season_id: string
          title: string
          video_url: string
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
