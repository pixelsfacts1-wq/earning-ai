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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      app_clients: {
        Row: {
          app_slug: string
          created_at: string
          id: string
          last_used_at: string | null
          redirect_uris: string[]
          revoked_at: string | null
          rotated_at: string
          token_hash: string
          token_hint: string
        }
        Insert: {
          app_slug: string
          created_at?: string
          id?: string
          last_used_at?: string | null
          redirect_uris?: string[]
          revoked_at?: string | null
          rotated_at?: string
          token_hash: string
          token_hint: string
        }
        Update: {
          app_slug?: string
          created_at?: string
          id?: string
          last_used_at?: string | null
          redirect_uris?: string[]
          revoked_at?: string | null
          rotated_at?: string
          token_hash?: string
          token_hint?: string
        }
        Relationships: []
      }
      integration_secrets: {
        Row: {
          integration_id: string
          key_ciphertext: string
          key_hint: string
          updated_at: string
        }
        Insert: {
          integration_id: string
          key_ciphertext: string
          key_hint: string
          updated_at?: string
        }
        Update: {
          integration_id?: string
          key_ciphertext?: string
          key_hint?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "integration_secrets_integration_id_fkey"
            columns: ["integration_id"]
            isOneToOne: true
            referencedRelation: "integrations"
            referencedColumns: ["id"]
          },
        ]
      }
      integrations: {
        Row: {
          base_url: string | null
          category: string
          created_at: string
          created_by: string | null
          default_model: string | null
          id: string
          key_saved_at: string | null
          key_saved_by: string | null
          last_error: string | null
          last_error_code: string | null
          last_test_ms: number | null
          last_tested_at: string | null
          name: string
          provider: string
          status: string
          updated_at: string
          used_by: string[]
        }
        Insert: {
          base_url?: string | null
          category: string
          created_at?: string
          created_by?: string | null
          default_model?: string | null
          id?: string
          key_saved_at?: string | null
          key_saved_by?: string | null
          last_error?: string | null
          last_error_code?: string | null
          last_test_ms?: number | null
          last_tested_at?: string | null
          name: string
          provider: string
          status?: string
          updated_at?: string
          used_by?: string[]
        }
        Update: {
          base_url?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          default_model?: string | null
          id?: string
          key_saved_at?: string | null
          key_saved_by?: string | null
          last_error?: string | null
          last_error_code?: string | null
          last_test_ms?: number | null
          last_tested_at?: string | null
          name?: string
          provider?: string
          status?: string
          updated_at?: string
          used_by?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "integrations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integrations_key_saved_by_fkey"
            columns: ["key_saved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kpi_activities: {
        Row: {
          author_id: string | null
          body: string | null
          created_at: string
          id: string
          kind: string
          lead_id: string
          mentions: string[]
          meta: Json
        }
        Insert: {
          author_id?: string | null
          body?: string | null
          created_at?: string
          id?: string
          kind: string
          lead_id: string
          mentions?: string[]
          meta?: Json
        }
        Update: {
          author_id?: string | null
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          lead_id?: string
          mentions?: string[]
          meta?: Json
        }
        Relationships: [
          {
            foreignKeyName: "kpi_activities_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "kpi_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      kpi_appointments: {
        Row: {
          created_at: string
          created_by: string | null
          duration_min: number
          expected_value: number | null
          host_id: string | null
          id: string
          kind: string
          lead_id: string
          location: string | null
          lost_reason: string | null
          next_step: string | null
          next_step_date: string | null
          outcome: string | null
          outcome_note: string | null
          remind_lead: boolean
          samples: string | null
          starts_at: string
          visitors: number | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          duration_min?: number
          expected_value?: number | null
          host_id?: string | null
          id?: string
          kind?: string
          lead_id: string
          location?: string | null
          lost_reason?: string | null
          next_step?: string | null
          next_step_date?: string | null
          outcome?: string | null
          outcome_note?: string | null
          remind_lead?: boolean
          samples?: string | null
          starts_at: string
          visitors?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          duration_min?: number
          expected_value?: number | null
          host_id?: string | null
          id?: string
          kind?: string
          lead_id?: string
          location?: string | null
          lost_reason?: string | null
          next_step?: string | null
          next_step_date?: string | null
          outcome?: string | null
          outcome_note?: string | null
          remind_lead?: boolean
          samples?: string | null
          starts_at?: string
          visitors?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "kpi_appointments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_appointments_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_appointments_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "kpi_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      kpi_email_templates: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          subject: string
          updated_at: string
          used_for: string
        }
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          subject: string
          updated_at?: string
          used_for?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          subject?: string
          updated_at?: string
          used_for?: string
        }
        Relationships: [
          {
            foreignKeyName: "kpi_email_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kpi_follow_ups: {
        Row: {
          comment: string | null
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string | null
          due_at: string
          id: string
          lead_id: string
          outcome: string | null
          owner_id: string | null
          snooze_count: number
          snoozed_until: string | null
          status: string
          title: string
          type: string
        }
        Insert: {
          comment?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          due_at: string
          id?: string
          lead_id: string
          outcome?: string | null
          owner_id?: string | null
          snooze_count?: number
          snoozed_until?: string | null
          status?: string
          title: string
          type?: string
        }
        Update: {
          comment?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          due_at?: string
          id?: string
          lead_id?: string
          outcome?: string | null
          owner_id?: string | null
          snooze_count?: number
          snoozed_until?: string | null
          status?: string
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "kpi_follow_ups_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_follow_ups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_follow_ups_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "kpi_leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_follow_ups_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kpi_leads: {
        Row: {
          company: string | null
          created_at: string
          created_by: string | null
          email: string | null
          expected_value: number | null
          first_reply_at: string | null
          form_answers: Json | null
          id: string
          last_activity_at: string
          location: string | null
          lost_reason: string | null
          name: string
          owner_id: string | null
          phone: string | null
          service: string | null
          source: string
          source_detail: string | null
          stage: string
          tags: string[]
          title: string | null
          updated_at: string
          website: string | null
        }
        Insert: {
          company?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          expected_value?: number | null
          first_reply_at?: string | null
          form_answers?: Json | null
          id?: string
          last_activity_at?: string
          location?: string | null
          lost_reason?: string | null
          name: string
          owner_id?: string | null
          phone?: string | null
          service?: string | null
          source?: string
          source_detail?: string | null
          stage?: string
          tags?: string[]
          title?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          company?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          expected_value?: number | null
          first_reply_at?: string | null
          form_answers?: Json | null
          id?: string
          last_activity_at?: string
          location?: string | null
          lost_reason?: string | null
          name?: string
          owner_id?: string | null
          phone?: string | null
          service?: string | null
          source?: string
          source_detail?: string | null
          stage?: string
          tags?: string[]
          title?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kpi_leads_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_leads_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kpi_notifications: {
        Row: {
          actor_id: string | null
          body: string | null
          created_at: string
          id: string
          kind: string
          lead_id: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        Insert: {
          actor_id?: string | null
          body?: string | null
          created_at?: string
          id?: string
          kind: string
          lead_id?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          lead_id?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kpi_notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_notifications_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "kpi_leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kpi_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          due_date: string | null
          id: string
          lead_id: string
          method: string | null
          note: string | null
          owner_id: string | null
          received_at: string | null
          reference: string | null
          service: string | null
          status: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          lead_id: string
          method?: string | null
          note?: string | null
          owner_id?: string | null
          received_at?: string | null
          reference?: string | null
          service?: string | null
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          lead_id?: string
          method?: string | null
          note?: string | null
          owner_id?: string | null
          received_at?: string | null
          reference?: string | null
          service?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "kpi_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_payments_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "kpi_leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_payments_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kpi_plans: {
        Row: {
          ads_spend: number
          appointments_goal: number
          created_at: string
          created_by: string | null
          deals_goal: number
          ends_on: string
          id: string
          name: string
          note: string | null
          other_spends: Json
          owner_id: string | null
          period: string
          sales_goal: number
          starts_on: string
          updated_at: string
        }
        Insert: {
          ads_spend?: number
          appointments_goal?: number
          created_at?: string
          created_by?: string | null
          deals_goal?: number
          ends_on: string
          id?: string
          name: string
          note?: string | null
          other_spends?: Json
          owner_id?: string | null
          period?: string
          sales_goal?: number
          starts_on: string
          updated_at?: string
        }
        Update: {
          ads_spend?: number
          appointments_goal?: number
          created_at?: string
          created_by?: string | null
          deals_goal?: number
          ends_on?: string
          id?: string
          name?: string
          note?: string | null
          other_spends?: Json
          owner_id?: string | null
          period?: string
          sales_goal?: number
          starts_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kpi_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_plans_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kpi_settings: {
        Row: {
          auto_follow_up_days: number
          browser_notify: boolean
          id: number
          merge_duplicates: boolean
          monthly_targets: Json
          notify_admin: boolean
          pay_email_client: boolean
          pay_remind_owner: boolean
          quiet_end: string
          quiet_start: string
          remind_missing_outcome: boolean
          remind_offset_min: number
          reminder_interval_min: number
          require_close_reason: boolean
          require_visit_notes: boolean
          round_robin: boolean
          signature: string | null
          sound: boolean
          track_opens: boolean
          updated_at: string
          updated_by: string | null
          whatsapp_autoreply: boolean
          whatsapp_owner: boolean
        }
        Insert: {
          auto_follow_up_days?: number
          browser_notify?: boolean
          id?: number
          merge_duplicates?: boolean
          monthly_targets?: Json
          notify_admin?: boolean
          pay_email_client?: boolean
          pay_remind_owner?: boolean
          quiet_end?: string
          quiet_start?: string
          remind_missing_outcome?: boolean
          remind_offset_min?: number
          reminder_interval_min?: number
          require_close_reason?: boolean
          require_visit_notes?: boolean
          round_robin?: boolean
          signature?: string | null
          sound?: boolean
          track_opens?: boolean
          updated_at?: string
          updated_by?: string | null
          whatsapp_autoreply?: boolean
          whatsapp_owner?: boolean
        }
        Update: {
          auto_follow_up_days?: number
          browser_notify?: boolean
          id?: number
          merge_duplicates?: boolean
          monthly_targets?: Json
          notify_admin?: boolean
          pay_email_client?: boolean
          pay_remind_owner?: boolean
          quiet_end?: string
          quiet_start?: string
          remind_missing_outcome?: boolean
          remind_offset_min?: number
          reminder_interval_min?: number
          require_close_reason?: boolean
          require_visit_notes?: boolean
          round_robin?: boolean
          signature?: string | null
          sound?: boolean
          track_opens?: boolean
          updated_at?: string
          updated_by?: string | null
          whatsapp_autoreply?: boolean
          whatsapp_owner?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "kpi_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          company: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          email: string
          full_name: string
          id: string
          intended_use: string
          role: string
          status: string
        }
        Insert: {
          company?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          email: string
          full_name: string
          id: string
          intended_use: string
          role?: string
          status?: string
        }
        Update: {
          company?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          email?: string
          full_name?: string
          id?: string
          intended_use?: string
          role?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      spend_alerts: {
        Row: {
          action: string
          cap_id: string | null
          created_at: string
          emailed_at: string | null
          id: string
          label: string
          limit_usd: number
          period_start: string
          scope_key: string
          spend_usd: number
          threshold: number
        }
        Insert: {
          action: string
          cap_id?: string | null
          created_at?: string
          emailed_at?: string | null
          id?: string
          label: string
          limit_usd: number
          period_start: string
          scope_key: string
          spend_usd: number
          threshold: number
        }
        Update: {
          action?: string
          cap_id?: string | null
          created_at?: string
          emailed_at?: string | null
          id?: string
          label?: string
          limit_usd?: number
          period_start?: string
          scope_key?: string
          spend_usd?: number
          threshold?: number
        }
        Relationships: [
          {
            foreignKeyName: "spend_alerts_cap_id_fkey"
            columns: ["cap_id"]
            isOneToOne: false
            referencedRelation: "spend_caps"
            referencedColumns: ["id"]
          },
        ]
      }
      spend_caps: {
        Row: {
          action: string
          amount_usd: number
          app_slug: string | null
          created_at: string
          id: string
          integration_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          action?: string
          amount_usd: number
          app_slug?: string | null
          created_at?: string
          id?: string
          integration_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          action?: string
          amount_usd?: number
          app_slug?: string | null
          created_at?: string
          id?: string
          integration_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "spend_caps_integration_id_fkey"
            columns: ["integration_id"]
            isOneToOne: false
            referencedRelation: "integrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spend_caps_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      spend_settings: {
        Row: {
          budget_usd: number | null
          default_action: string
          email_alerts: boolean
          id: boolean
          inapp_alerts: boolean
          muted_admins: string[]
          reset_day: number
          thresholds: number[]
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          budget_usd?: number | null
          default_action?: string
          email_alerts?: boolean
          id?: boolean
          inapp_alerts?: boolean
          muted_admins?: string[]
          reset_day?: number
          thresholds?: number[]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          budget_usd?: number | null
          default_action?: string
          email_alerts?: boolean
          id?: boolean
          inapp_alerts?: boolean
          muted_admins?: string[]
          reset_day?: number
          thresholds?: number[]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "spend_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      spend_unit_prices: {
        Row: {
          integration_id: string | null
          note: string | null
          price_key: string
          updated_at: string
          updated_by: string | null
          usd: number
        }
        Insert: {
          integration_id?: string | null
          note?: string | null
          price_key: string
          updated_at?: string
          updated_by?: string | null
          usd: number
        }
        Update: {
          integration_id?: string | null
          note?: string | null
          price_key?: string
          updated_at?: string
          updated_by?: string | null
          usd?: number
        }
        Relationships: [
          {
            foreignKeyName: "spend_unit_prices_integration_id_fkey"
            columns: ["integration_id"]
            isOneToOne: false
            referencedRelation: "integrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spend_unit_prices_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sso_codes: {
        Row: {
          app_slug: string
          code_hash: string
          created_at: string
          expires_at: string
          purpose: string
          redirect_uri: string | null
          used_at: string | null
          user_id: string
        }
        Insert: {
          app_slug: string
          code_hash: string
          created_at?: string
          expires_at: string
          purpose: string
          redirect_uri?: string | null
          used_at?: string | null
          user_id: string
        }
        Update: {
          app_slug?: string
          code_hash?: string
          created_at?: string
          expires_at?: string
          purpose?: string
          redirect_uri?: string | null
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      sso_user_state: {
        Row: {
          signed_out_at: string
          user_id: string
        }
        Insert: {
          signed_out_at?: string
          user_id: string
        }
        Update: {
          signed_out_at?: string
          user_id?: string
        }
        Relationships: []
      }
      usage_events: {
        Row: {
          app_slug: string
          cost_source: string
          cost_usd: number
          created_at: string
          endpoint: string
          error_code: string | null
          feature: string | null
          http_status: number | null
          id: string
          integration_id: string | null
          latency_ms: number | null
          model: string | null
          provider: string
          status: string
          tokens_in: number | null
          tokens_out: number | null
          unit: string
          units: number
        }
        Insert: {
          app_slug: string
          cost_source: string
          cost_usd?: number
          created_at?: string
          endpoint: string
          error_code?: string | null
          feature?: string | null
          http_status?: number | null
          id?: string
          integration_id?: string | null
          latency_ms?: number | null
          model?: string | null
          provider: string
          status: string
          tokens_in?: number | null
          tokens_out?: number | null
          unit: string
          units?: number
        }
        Update: {
          app_slug?: string
          cost_source?: string
          cost_usd?: number
          created_at?: string
          endpoint?: string
          error_code?: string | null
          feature?: string | null
          http_status?: number | null
          id?: string
          integration_id?: string | null
          latency_ms?: number | null
          model?: string | null
          provider?: string
          status?: string
          tokens_in?: number | null
          tokens_out?: number | null
          unit?: string
          units?: number
        }
        Relationships: [
          {
            foreignKeyName: "usage_events_integration_id_fkey"
            columns: ["integration_id"]
            isOneToOne: false
            referencedRelation: "integrations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      decide_access_request: {
        Args: { decision: string; target: string }
        Returns: {
          company: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          email: string
          full_name: string
          id: string
          intended_use: string
          role: string
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      kpi_team: {
        Args: never
        Returns: {
          email: string
          full_name: string
          id: string
          role: string
        }[]
      }
      spend_daily: {
        Args: { p_from: string; p_to: string }
        Returns: {
          app_slug: string
          calls: number
          cost: number
          day: string
          errors: number
          estimated_cost: number
          integration_id: string
          provider: string
          reported_cost: number
        }[]
      }
      spend_period_totals: {
        Args: { p_from: string }
        Returns: {
          app_slug: string
          calls: number
          cost: number
          integration_id: string
          provider: string
        }[]
      }
      spend_rollup: {
        Args: { p_from: string; p_to: string }
        Returns: {
          app_slug: string
          calls: number
          cost: number
          errors: number
          estimated_cost: number
          feature: string
          integration_id: string
          is_model: boolean
          last_at: string
          last_estimated_at: string
          last_reported_at: string
          provider: string
          reported_cost: number
          target: string
          tokens_in: number
          tokens_out: number
          units: number
          unknown_calls: number
        }[]
      }
      sync_admin_emails: { Args: { emails: string[] }; Returns: number }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
