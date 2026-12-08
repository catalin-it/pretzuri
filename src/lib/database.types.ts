export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      affiliate_commissions: {
        Row: {
          amount: number
          created_at: string
          currency: string
          external_ref: string
          id: number
          merchant_id: number | null
          network: string
          occurred_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          external_ref: string
          id?: never
          merchant_id?: number | null
          network: string
          occurred_at: string
          status: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          external_ref?: string
          id?: never
          merchant_id?: number | null
          network?: string
          occurred_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_commissions_merchant_id_fkey"
            columns: ["merchant_id"]
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      alert_outbox: {
        Row: {
          alert_id: number
          attempts: number
          claimed_at: string | null
          created_at: string
          email_done: boolean
          id: number
          kind: string
          last_error: string | null
          offer_id: number | null
          price: number
          product_id: number
          push_done: boolean
          ref_price: number | null
          send_email: boolean
          send_push: boolean
          sent_at: string | null
          status: string
          target_price: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          alert_id: number
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          email_done?: boolean
          id?: never
          kind?: string
          last_error?: string | null
          offer_id?: number | null
          price: number
          product_id: number
          push_done?: boolean
          ref_price?: number | null
          send_email: boolean
          send_push: boolean
          sent_at?: string | null
          status?: string
          target_price: number
          user_id: string
        }
        Update: {
          alert_id?: number
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          email_done?: boolean
          id?: never
          kind?: string
          last_error?: string | null
          offer_id?: number | null
          price?: number
          product_id?: number
          push_done?: boolean
          ref_price?: number | null
          send_email?: boolean
          send_push?: boolean
          sent_at?: string | null
          status?: string
          target_price?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alert_outbox_alert_id_fkey"
            columns: ["alert_id"]
            referencedRelation: "price_alerts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alert_outbox_offer_id_fkey"
            columns: ["offer_id"]
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alert_outbox_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_aliases: {
        Row: {
          alias_norm: string
          brand_id: number
        }
        ComputedFields: never
        Insert: {
          alias_norm: string
          brand_id: number
        }
        Update: {
          alias_norm?: string
          brand_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "brand_aliases_brand_id_fkey"
            columns: ["brand_id"]
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
        ]
      }
      brands: {
        Row: {
          created_at: string
          id: number
          name: string
          name_norm: string | null
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          name: string
          name_norm?: never
          slug: string
        }
        Update: {
          created_at?: string
          id?: never
          name?: string
          name_norm?: never
          slug?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          depth: number
          id: number
          is_active: boolean
          name_en: string
          name_ro: string
          parent_id: number | null
          path: string
          slug: string
          sort_order: number
          spec_filters: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          depth?: number
          id?: never
          is_active?: boolean
          name_en: string
          name_ro: string
          parent_id?: number | null
          path?: string
          slug: string
          sort_order?: number
          spec_filters?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          depth?: number
          id?: never
          is_active?: boolean
          name_en?: string
          name_ro?: string
          parent_id?: number | null
          path?: string
          slug?: string
          sort_order?: number
          spec_filters?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      category_mappings: {
        Row: {
          category_id: number | null
          created_at: string
          id: number
          merchant_id: number
          offer_count: number
          source_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id?: number | null
          created_at?: string
          id?: never
          merchant_id: number
          offer_count?: number
          source_path: string
          updated_at?: string
        }
        Update: {
          category_id?: number | null
          created_at?: string
          id?: never
          merchant_id?: number
          offer_count?: number
          source_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "category_mappings_category_id_fkey"
            columns: ["category_id"]
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "category_mappings_merchant_id_fkey"
            columns: ["merchant_id"]
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      click_daily: {
        Row: {
          bot_clicks: number
          clicks: number
          day: string
          merchant_id: number
          offer_id: number
          source: string
        }
        ComputedFields: never
        Insert: {
          bot_clicks?: number
          clicks?: number
          day: string
          merchant_id: number
          offer_id: number
          source: string
        }
        Update: {
          bot_clicks?: number
          clicks?: number
          day?: string
          merchant_id?: number
          offer_id?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "click_daily_merchant_id_fkey"
            columns: ["merchant_id"]
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "click_daily_offer_id_fkey"
            columns: ["offer_id"]
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
        ]
      }
      clicks: {
        Row: {
          clicked_at: string
          id: number
          is_bot: boolean
          merchant_id: number
          offer_id: number
          product_id: number
          source: string
        }
        ComputedFields: never
        Insert: {
          clicked_at?: string
          id?: never
          is_bot?: boolean
          merchant_id: number
          offer_id: number
          product_id: number
          source?: string
        }
        Update: {
          clicked_at?: string
          id?: never
          is_bot?: boolean
          merchant_id?: number
          offer_id?: number
          product_id?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "clicks_merchant_id_fkey"
            columns: ["merchant_id"]
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clicks_offer_id_fkey"
            columns: ["offer_id"]
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_requests: {
        Row: {
          category: string
          created_at: string
          email: string
          handled_at: string | null
          id: number
          locale: string
          name: string
          note: string | null
          notified_at: string | null
          reason: string
          status: string
          url: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          email: string
          handled_at?: string | null
          id?: never
          locale?: string
          name: string
          note?: string | null
          notified_at?: string | null
          reason: string
          status?: string
          url?: string | null
          user_id?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          email?: string
          handled_at?: string | null
          id?: never
          locale?: string
          name?: string
          note?: string | null
          notified_at?: string | null
          reason?: string
          status?: string
          url?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      cpc_rates: {
        Row: {
          category_id: number | null
          cpc: number
          created_at: string
          currency: string
          id: number
          is_active: boolean
          merchant_id: number
          valid_from: string
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          category_id?: number | null
          cpc: number
          created_at?: string
          currency?: string
          id?: never
          is_active?: boolean
          merchant_id: number
          valid_from?: string
          valid_to?: string | null
        }
        Update: {
          category_id?: number | null
          cpc?: number
          created_at?: string
          currency?: string
          id?: never
          is_active?: boolean
          merchant_id?: number
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cpc_rates_category_id_fkey"
            columns: ["category_id"]
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cpc_rates_merchant_id_fkey"
            columns: ["merchant_id"]
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      favorites: {
        Row: {
          created_at: string
          price_at_add: number | null
          product_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          price_at_add?: number | null
          product_id: number
          user_id: string
        }
        Update: {
          created_at?: string
          price_at_add?: number | null
          product_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_health_alerts: {
        Row: {
          created_at: string
          detail: string
          feed_source_id: number
          id: number
          notified_at: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail: string
          feed_source_id: number
          id?: never
          notified_at?: string | null
          state: string
        }
        Update: {
          created_at?: string
          detail?: string
          feed_source_id?: number
          id?: never
          notified_at?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_health_alerts_feed_source_id_fkey"
            columns: ["feed_source_id"]
            referencedRelation: "feed_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_run_errors: {
        Row: {
          created_at: string
          external_id: string | null
          field: string | null
          id: number
          reason: string
          row_number: number | null
          run_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          external_id?: string | null
          field?: string | null
          id?: never
          reason: string
          row_number?: number | null
          run_id: number
        }
        Update: {
          created_at?: string
          external_id?: string | null
          field?: string | null
          id?: never
          reason?: string
          row_number?: number | null
          run_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "feed_run_errors_run_id_fkey"
            columns: ["run_id"]
            referencedRelation: "feed_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_runs: {
        Row: {
          categories_unmapped: number
          feed_source_id: number
          finished_at: string | null
          id: number
          matches_queued: number
          message: string | null
          offers_expired: number
          offers_new: number
          offers_unchanged: number
          offers_updated: number
          peak_rss_mb: number | null
          price_changes: number
          products_new: number
          rows_invalid: number
          rows_read: number
          rows_valid: number
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          categories_unmapped?: number
          feed_source_id: number
          finished_at?: string | null
          id?: never
          matches_queued?: number
          message?: string | null
          offers_expired?: number
          offers_new?: number
          offers_unchanged?: number
          offers_updated?: number
          peak_rss_mb?: number | null
          price_changes?: number
          products_new?: number
          rows_invalid?: number
          rows_read?: number
          rows_valid?: number
          started_at?: string
          status?: string
        }
        Update: {
          categories_unmapped?: number
          feed_source_id?: number
          finished_at?: string | null
          id?: never
          matches_queued?: number
          message?: string | null
          offers_expired?: number
          offers_new?: number
          offers_unchanged?: number
          offers_updated?: number
          peak_rss_mb?: number | null
          price_changes?: number
          products_new?: number
          rows_invalid?: number
          rows_read?: number
          rows_valid?: number
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_runs_feed_source_id_fkey"
            columns: ["feed_source_id"]
            referencedRelation: "feed_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_sources: {
        Row: {
          created_at: string
          etag: string | null
          id: number
          is_active: boolean
          last_modified: string | null
          last_row_count: number | null
          last_run_at: string | null
          merchant_id: number
          name: string
          next_run_at: string
          options: NonNullable<Json>
          schedule_minutes: number
          type: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          etag?: string | null
          id?: never
          is_active?: boolean
          last_modified?: string | null
          last_row_count?: number | null
          last_run_at?: string | null
          merchant_id: number
          name: string
          next_run_at?: string
          options?: NonNullable<Json>
          schedule_minutes?: number
          type: string
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          etag?: string | null
          id?: never
          is_active?: boolean
          last_modified?: string | null
          last_row_count?: number | null
          last_run_at?: string | null
          merchant_id?: number
          name?: string
          next_run_at?: string
          options?: NonNullable<Json>
          schedule_minutes?: number
          type?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_sources_merchant_id_fkey"
            columns: ["merchant_id"]
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      import_requests: {
        Row: {
          feed_source_id: number
          id: number
          picked_at: string | null
          requested_at: string
          requested_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          feed_source_id: number
          id?: never
          picked_at?: string | null
          requested_at?: string
          requested_by?: string | null
          status?: string
        }
        Update: {
          feed_source_id?: number
          id?: never
          picked_at?: string | null
          requested_at?: string
          requested_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_requests_feed_source_id_fkey"
            columns: ["feed_source_id"]
            referencedRelation: "feed_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      job_health_alerts: {
        Row: {
          created_at: string
          detail: string
          id: number
          jobname: string
          message: string | null
          notified_at: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail: string
          id?: never
          jobname: string
          message?: string | null
          notified_at?: string | null
          state: string
        }
        Update: {
          created_at?: string
          detail?: string
          id?: never
          jobname?: string
          message?: string | null
          notified_at?: string | null
          state?: string
        }
        Relationships: []
      }
      match_queue: {
        Row: {
          candidates: NonNullable<Json>
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: number
          offer_id: number
          product_id: number
          reason: string
          status: string
        }
        ComputedFields: never
        Insert: {
          candidates?: NonNullable<Json>
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: never
          offer_id: number
          product_id: number
          reason: string
          status?: string
        }
        Update: {
          candidates?: NonNullable<Json>
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: never
          offer_id?: number
          product_id?: number
          reason?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_queue_offer_id_fkey"
            columns: ["offer_id"]
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_queue_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      merchants: {
        Row: {
          affiliate_network: string | null
          cpc_enabled: boolean
          created_at: string
          description: string | null
          has_affiliate: boolean
          id: number
          is_active: boolean
          logo_path: string | null
          name: string
          rating_avg: number | null
          rating_count: number
          shipping_info: string | null
          slug: string
          updated_at: string
          website: string
        }
        ComputedFields: never
        Insert: {
          affiliate_network?: string | null
          cpc_enabled?: boolean
          created_at?: string
          description?: string | null
          has_affiliate?: boolean
          id?: never
          is_active?: boolean
          logo_path?: string | null
          name: string
          rating_avg?: number | null
          rating_count?: number
          shipping_info?: string | null
          slug: string
          updated_at?: string
          website: string
        }
        Update: {
          affiliate_network?: string | null
          cpc_enabled?: boolean
          created_at?: string
          description?: string | null
          has_affiliate?: boolean
          id?: never
          is_active?: boolean
          logo_path?: string | null
          name?: string
          rating_avg?: number | null
          rating_count?: number
          shipping_info?: string | null
          slug?: string
          updated_at?: string
          website?: string
        }
        Relationships: []
      }
      moderation_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: Json | null
          id: number
          reason: string | null
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          id?: never
          reason?: string | null
          target_id: string
          target_type: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          id?: never
          reason?: string | null
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      notification_outbox: {
        Row: {
          attempts: number
          claimed_at: string | null
          created_at: string
          decision: string | null
          id: number
          kind: string
          merchant_name: string
          next_attempt_at: string
          outcome: string | null
          reason: string | null
          report_id: number | null
          review_id: number | null
          review_removed: boolean
          sent_at: string | null
          status: string
          user_id: string
          via_notice: boolean
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          decision?: string | null
          id?: never
          kind: string
          merchant_name: string
          next_attempt_at?: string
          outcome?: string | null
          reason?: string | null
          report_id?: number | null
          review_id?: number | null
          review_removed?: boolean
          sent_at?: string | null
          status?: string
          user_id: string
          via_notice?: boolean
        }
        Update: {
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          decision?: string | null
          id?: never
          kind?: string
          merchant_name?: string
          next_attempt_at?: string
          outcome?: string | null
          reason?: string | null
          report_id?: number | null
          review_id?: number | null
          review_removed?: boolean
          sent_at?: string | null
          status?: string
          user_id?: string
          via_notice?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "notification_outbox_report_id_fkey"
            columns: ["report_id"]
            referencedRelation: "review_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_outbox_review_id_fkey"
            columns: ["review_id"]
            referencedRelation: "reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      offers: {
        Row: {
          affiliate_url: string | null
          availability: string
          brand_raw: string | null
          category_raw: string | null
          currency: string
          expired_at: string | null
          external_id: string
          feed_source_id: number | null
          first_seen_at: string
          gtin: string | null
          id: number
          image_checked_at: string | null
          image_fail_count: number
          image_last_error: string | null
          image_url: string | null
          is_active: boolean
          last_seen_at: string
          match_method: string | null
          match_score: number | null
          merchant_id: number
          mpn: string | null
          old_price: number | null
          price: number
          product_id: number
          shipping_cost: number | null
          shipping_days: string | null
          title: string
          total_price: number | null
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          affiliate_url?: string | null
          availability?: string
          brand_raw?: string | null
          category_raw?: string | null
          currency?: string
          expired_at?: string | null
          external_id: string
          feed_source_id?: number | null
          first_seen_at?: string
          gtin?: string | null
          id?: never
          image_checked_at?: string | null
          image_fail_count?: number
          image_last_error?: string | null
          image_url?: string | null
          is_active?: boolean
          last_seen_at?: string
          match_method?: string | null
          match_score?: number | null
          merchant_id: number
          mpn?: string | null
          old_price?: number | null
          price: number
          product_id: number
          shipping_cost?: number | null
          shipping_days?: string | null
          title: string
          total_price?: never
          updated_at?: string
          url: string
        }
        Update: {
          affiliate_url?: string | null
          availability?: string
          brand_raw?: string | null
          category_raw?: string | null
          currency?: string
          expired_at?: string | null
          external_id?: string
          feed_source_id?: number | null
          first_seen_at?: string
          gtin?: string | null
          id?: never
          image_checked_at?: string | null
          image_fail_count?: number
          image_last_error?: string | null
          image_url?: string | null
          is_active?: boolean
          last_seen_at?: string
          match_method?: string | null
          match_score?: number | null
          merchant_id?: number
          mpn?: string | null
          old_price?: number | null
          price?: number
          product_id?: number
          shipping_cost?: number | null
          shipping_days?: string | null
          title?: string
          total_price?: never
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "offers_feed_source_id_fkey"
            columns: ["feed_source_id"]
            referencedRelation: "feed_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_merchant_id_fkey"
            columns: ["merchant_id"]
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      price_alerts: {
        Row: {
          created_at: string
          id: number
          is_active: boolean
          kind: string
          last_notified_at: string | null
          last_notified_price: number | null
          notify_email: boolean
          notify_push: boolean
          product_id: number
          ref_price: number | null
          target_price: number
          unsubscribe_token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          is_active?: boolean
          kind?: string
          last_notified_at?: string | null
          last_notified_price?: number | null
          notify_email?: boolean
          notify_push?: boolean
          product_id: number
          ref_price?: number | null
          target_price: number
          unsubscribe_token?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: never
          is_active?: boolean
          kind?: string
          last_notified_at?: string | null
          last_notified_price?: number | null
          notify_email?: boolean
          notify_push?: boolean
          product_id?: number
          ref_price?: number | null
          target_price?: number
          unsubscribe_token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_alerts_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      price_drop_set: {
        Row: {
          history_days: number
          lowest_30d: number
          offer_id: number
          percent: number
          period_start: string
          price: number
          product_id: number
        }
        ComputedFields: never
        Insert: {
          history_days: number
          lowest_30d: number
          offer_id: number
          percent: number
          period_start: string
          price: number
          product_id: number
        }
        Update: {
          history_days?: number
          lowest_30d?: number
          offer_id?: number
          percent?: number
          period_start?: string
          price?: number
          product_id?: number
        }
        Relationships: []
      }
      price_history: {
        Row: {
          availability: string
          id: number
          offer_id: number
          price: number
          product_id: number
          recorded_at: string
          shipping_cost: number | null
        }
        ComputedFields: never
        Insert: {
          availability: string
          id?: never
          offer_id: number
          price: number
          product_id: number
          recorded_at?: string
          shipping_cost?: number | null
        }
        Update: {
          availability?: string
          id?: never
          offer_id?: number
          price?: number
          product_id?: number
          recorded_at?: string
          shipping_cost?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "price_history_offer_id_fkey"
            columns: ["offer_id"]
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_history_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_distinct: {
        Row: {
          created_at: string
          product_a: number
          product_b: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          product_a: number
          product_b: number
        }
        Update: {
          created_at?: string
          product_a?: number
          product_b?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_distinct_product_a_fkey"
            columns: ["product_a"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_distinct_product_b_fkey"
            columns: ["product_b"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          created_at: string
          height: number | null
          id: number
          product_id: number
          sort_order: number
          source_url: string | null
          storage_path: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          height?: number | null
          id?: never
          product_id: number
          sort_order?: number
          source_url?: string | null
          storage_path: string
          width?: number | null
        }
        Update: {
          created_at?: string
          height?: number | null
          id?: never
          product_id?: number
          sort_order?: number
          source_url?: string | null
          storage_path?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_redirects: {
        Row: {
          created_at: string
          old_slug: string
          product_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          old_slug: string
          product_id: number
        }
        Update: {
          created_at?: string
          old_slug?: string
          product_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_redirects_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          brand_id: number | null
          category_id: number | null
          created_at: string
          description: string | null
          gtins: string[]
          id: number
          image_path: string | null
          max_price: number | null
          merged_into: number | null
          min_price: number | null
          mpn_norm: string | null
          offer_count: number
          search_tsv: unknown
          slug: string
          specs: NonNullable<Json>
          status: string
          title: string
          title_norm: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brand_id?: number | null
          category_id?: number | null
          created_at?: string
          description?: string | null
          gtins?: string[]
          id?: never
          image_path?: string | null
          max_price?: number | null
          merged_into?: number | null
          min_price?: number | null
          mpn_norm?: string | null
          offer_count?: number
          search_tsv?: unknown
          slug: string
          specs?: NonNullable<Json>
          status?: string
          title: string
          title_norm?: never
          updated_at?: string
        }
        Update: {
          brand_id?: number | null
          category_id?: number | null
          created_at?: string
          description?: string | null
          gtins?: string[]
          id?: never
          image_path?: string | null
          max_price?: number | null
          merged_into?: number | null
          min_price?: number | null
          mpn_norm?: string | null
          offer_count?: number
          search_tsv?: unknown
          slug?: string
          specs?: NonNullable<Json>
          status?: string
          title?: string
          title_norm?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_brand_id_fkey"
            columns: ["brand_id"]
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_merged_into_fkey"
            columns: ["merged_into"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          alert_email_digest: boolean
          created_at: string
          display_name: string | null
          email_alerts: boolean
          id: string
          locale: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alert_email_digest?: boolean
          created_at?: string
          display_name?: string | null
          email_alerts?: boolean
          id: string
          locale?: string
          updated_at?: string
        }
        Update: {
          alert_email_digest?: boolean
          created_at?: string
          display_name?: string | null
          email_alerts?: boolean
          id?: string
          locale?: string
          updated_at?: string
        }
        Relationships: []
      }
      promotions: {
        Row: {
          category_id: number | null
          created_at: string
          ends_at: string
          id: number
          is_active: boolean
          label: string
          merchant_id: number
          product_id: number | null
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          category_id?: number | null
          created_at?: string
          ends_at: string
          id?: never
          is_active?: boolean
          label?: string
          merchant_id: number
          product_id?: number | null
          starts_at: string
        }
        Update: {
          category_id?: number | null
          created_at?: string
          ends_at?: string
          id?: never
          is_active?: boolean
          label?: string
          merchant_id?: number
          product_id?: number | null
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "promotions_category_id_fkey"
            columns: ["category_id"]
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotions_merchant_id_fkey"
            columns: ["merchant_id"]
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotions_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: number
          last_used_at: string | null
          p256dh: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: never
          last_used_at?: string | null
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: never
          last_used_at?: string | null
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      review_reports: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_reason: string | null
          details: string | null
          id: number
          reason: string
          reporter_id: string | null
          review_id: number
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          details?: string | null
          id?: never
          reason: string
          reporter_id?: string | null
          review_id: number
          status?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          details?: string | null
          id?: never
          reason?: string
          reporter_id?: string | null
          review_id?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_reports_review_id_fkey"
            columns: ["review_id"]
            referencedRelation: "reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          body: string
          created_at: string
          id: number
          merchant_id: number
          moderated_at: string | null
          moderated_by: string | null
          moderation_reason: string | null
          rating: number
          status: string
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: never
          merchant_id: number
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          rating: number
          status?: string
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: never
          merchant_id?: number
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          rating?: number
          status?: string
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_merchant_id_fkey"
            columns: ["merchant_id"]
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      rpc_throttle: {
        Row: {
          calls: number
          minute: string
          name: string
          slot: number
        }
        ComputedFields: never
        Insert: {
          calls: number
          minute: string
          name: string
          slot?: number
        }
        Update: {
          calls?: number
          minute?: string
          name?: string
          slot?: number
        }
        Relationships: []
      }
      search_misses: {
        Row: {
          day: string
          hits: number
          query: string
        }
        ComputedFields: never
        Insert: {
          day?: string
          hits?: number
          query: string
        }
        Update: {
          day?: string
          hits?: number
          query?: string
        }
        Relationships: []
      }
      search_synonyms: {
        Row: {
          id: number
          terms: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          terms: string[]
          updated_at?: string
        }
        Update: {
          id?: never
          terms?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      settings: {
        Row: {
          description: string | null
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          description?: string | null
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      site_maintenance: {
        Row: {
          enabled: boolean
          ends_at: string | null
          id: number
          message_en: string
          message_ro: string
          starts_at: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          ends_at?: string | null
          id?: number
          message_en?: string
          message_ro?: string
          starts_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          ends_at?: string | null
          id?: number
          message_en?: string
          message_ro?: string
          starts_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          granted_by: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by?: string | null
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string | null
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      view_history: {
        Row: {
          product_id: number
          user_id: string
          viewed_at: string
        }
        ComputedFields: never
        Insert: {
          product_id: number
          user_id: string
          viewed_at?: string
        }
        Update: {
          product_id?: number
          user_id?: string
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "view_history_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_click_stats: {
        Args: { p_days?: number }
        Returns: {
          bot_clicks: number
          clicks: number
          day: string
          merchant_id: number
          merchant_name: string
        }[]
      }
      admin_cron_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          expected_gap_min: number
          failures_24h: number
          jobname: string
          last_end: string
          last_error: string
          last_error_at: string
          last_start: string
          last_status: string
          schedule: string
        }[]
      }
      admin_dashboard: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_decide_report: {
        Args: {
          p_decision: string
          p_reason: string
          p_remove_review?: boolean
          p_report_id: number
        }
        Returns: undefined
      }
      admin_delete_synonyms: { Args: { p_id: number }; Returns: undefined }
      admin_guard: { Args: Record<PropertyKey, never>; Returns: string }
      admin_list_staff: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          granted_at: string
          granted_by_email: string
          has_mfa: boolean
          last_sign_in_at: string
          role: string
          user_id: string
        }[]
      }
      admin_list_users: {
        Args: { p_limit?: number; p_offset?: number; p_search?: string }
        Returns: {
          alerts_count: number
          created_at: string
          email: string
          favorites_count: number
          has_mfa: boolean
          id: string
          is_admin: boolean
          last_sign_in_at: string
          reviews_count: number
          total_count: number
        }[]
      }
      admin_log: {
        Args: {
          p_action: string
          p_actor: string
          p_details: Json
          p_reason: string
          p_target: string
          p_type: string
        }
        Returns: undefined
      }
      admin_map_categories: {
        Args: { p_category_id: number; p_mapping_ids: number[] }
        Returns: number
      }
      admin_merge_products: {
        Args: { p_queue_id?: number; p_source: number; p_target: number }
        Returns: Json
      }
      admin_moderate_review: {
        Args: { p_action: string; p_reason?: string; p_review_id: number }
        Returns: undefined
      }
      admin_quality_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          issue: string
          n: number
        }[]
      }
      admin_quality_products: {
        Args: { p_issue: string; p_limit?: number }
        Returns: {
          id: number
          min_price: number
          offer_count: number
          slug: string
          title: string
        }[]
      }
      admin_quality_shipping: {
        Args: Record<PropertyKey, never>
        Returns: {
          merchant_id: number
          merchant_name: string
          missing: number
          total: number
        }[]
      }
      admin_reject_match: {
        Args: { p_candidate_ids?: number[]; p_queue_id: number }
        Returns: number
      }
      admin_run_feed: { Args: { p_feed_source_id: number }; Returns: boolean }
      admin_save_synonyms: {
        Args: { p_id: number; p_terms: string[] }
        Returns: number
      }
      admin_search_misses: {
        Args: { p_days?: number; p_limit?: number }
        Returns: {
          days: number
          hits: number
          last_day: string
          query: string
        }[]
      }
      admin_set_maintenance: {
        Args: {
          p_enabled: boolean
          p_ends_at: string
          p_message_en: string
          p_message_ro: string
          p_starts_at: string
        }
        Returns: undefined
      }
      admin_set_product_details: {
        Args: {
          p_brand?: string
          p_category_path?: string
          p_product_id: number
        }
        Returns: Json
      }
      admin_set_role: {
        Args: { p_grant: boolean; p_user_id: string }
        Returns: undefined
      }
      admin_set_staff_role: {
        Args: { p_email: string; p_reason: string; p_role: string }
        Returns: string
      }
      admin_setting_valid: {
        Args: { p_key: string; p_value: Json }
        Returns: boolean
      }
      admin_split_product: {
        Args: { p_offer_ids: number[]; p_product_id: number; p_title?: string }
        Returns: Json
      }
      admin_staff_log: {
        Args: { p_limit?: number }
        Returns: {
          actor_email: string
          created_at: string
          from_role: string
          reason: string
          target_email: string
          to_role: string
        }[]
      }
      admin_update_settings: { Args: { p_values: Json }; Returns: number }
      alert_cancel_pending: { Args: { p_alert_id: number }; Returns: undefined }
      alert_current_price: { Args: { p_product_id: number }; Returns: number }
      alert_digest_due: { Args: { p_at: string }; Returns: string }
      alert_drop_threshold: { Args: { p_ref: number }; Returns: number }
      alert_email_due: {
        Args: { p_created_at: string; p_user_id: string }
        Returns: boolean
      }
      alert_last_known_price: {
        Args: { p_product_id: number }
        Returns: number
      }
      alert_price_series: {
        Args: { p_days?: number }
        Returns: {
          day: string
          min_price: number
          product_id: number
        }[]
      }
      alert_unsubscribe: { Args: { p_token: string }; Returns: boolean }
      alert_unsubscribe_preview: {
        Args: { p_token: string }
        Returns: {
          is_active: boolean
          product_title: string
        }[]
      }
      brand_product_counts: {
        Args: { p_slug?: string }
        Returns: {
          id: number
          name: string
          product_count: number
          slug: string
        }[]
      }
      category_subtree: { Args: { p_path: string }; Returns: number[] }
      category_tree: {
        Args: Record<PropertyKey, never>
        Returns: {
          depth: number
          id: number
          name_en: string
          name_ro: string
          parent_id: number
          path: string
          product_count: number
          slug: string
          sort_order: number
        }[]
      }
      check_feed_health: { Args: Record<PropertyKey, never>; Returns: number }
      check_job_health: { Args: Record<PropertyKey, never>; Returns: number }
      claim_alert_outbox: {
        Args: { p_limit?: number }
        Returns: {
          alert_id: number
          digest: boolean
          email: string
          email_deferred: boolean
          kind: string
          locale: string
          merchant_name: string
          outbox_id: number
          price: number
          product_slug: string
          product_title: string
          ref_price: number
          send_email: boolean
          send_push: boolean
          subscriptions: Json
          target_price: number
          unsubscribe_token: string
          user_id: string
        }[]
      }
      claim_notification_outbox: {
        Args: { p_limit?: number }
        Returns: {
          created_at: string
          decision: string
          email: string
          id: number
          kind: string
          locale: string
          merchant_name: string
          outcome: string
          reason: string
          report_id: number
          review_removed: boolean
          via_notice: boolean
        }[]
      }
      complete_alert_outbox: {
        Args: {
          p_dead_subscription_ids?: number[]
          p_email_ok: boolean
          p_error?: string
          p_outbox_id: number
          p_push_ok: boolean
          p_used_subscription_ids?: number[]
        }
        Returns: undefined
      }
      complete_notification_outbox: {
        Args: { p_id: number; p_result: string }
        Returns: undefined
      }
      cron_expected_gap_min: {
        Args: { p_jobname: string; p_schedule: string }
        Returns: number
      }
      defer_alert_email: { Args: { p_outbox_id: number }; Returns: undefined }
      delete_my_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_due_feeds: { Args: Record<PropertyKey, never>; Returns: number }
      evaluate_price_alerts: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_stale_offers: { Args: Record<PropertyKey, never>; Returns: number }
      f_unaccent: { Args: { "": string }; Returns: string }
      feed_health_flags: {
        Args: { p_feed_source_id: number; p_now?: string }
        Returns: string[]
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      job_health_flags: {
        Args: { p_now?: string }
        Returns: {
          flag: string
          jobname: string
          message: string
        }[]
      }
      kick_alerts_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      maintenance_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          ends_at: string
          message_en: string
          message_ro: string
        }[]
      }
      mark_contact_notified: { Args: { p_ids: number[] }; Returns: number }
      mark_feed_health_notified: { Args: { p_ids: number[] }; Returns: number }
      mark_job_health_notified: { Args: { p_ids: number[] }; Returns: number }
      merchant_price_stats: {
        Args: { p_merchant_id: number }
        Returns: {
          compared: number
          lowest: number
        }[]
      }
      merchant_shipping_stats: {
        Args: { p_merchant_id: number }
        Returns: {
          common_days: string
          common_days_count: number
          free: number
          known: number
          max_paid: number
          min_paid: number
          offers: number
        }[]
      }
      my_staff_role: { Args: Record<PropertyKey, never>; Returns: string }
      norm_text: { Args: { "": string }; Returns: string }
      offer_lowest_30d: { Args: { p_offer_id: number }; Returns: number }
      offer_price_period_start: {
        Args: { p_offer_id: number }
        Returns: string
      }
      offer_tracked_since: { Args: { p_offer_id: number }; Returns: string }
      pending_contact_notifications: {
        Args: { p_limit?: number }
        Returns: {
          category: string
          created_at: string
          id: number
        }[]
      }
      pending_feed_health_notifications: {
        Args: { p_limit?: number }
        Returns: {
          created_at: string
          detail: string
          feed_name: string
          feed_source_id: number
          id: number
          merchant_name: string
          state: string
        }[]
      }
      pending_job_health_notifications: {
        Args: { p_limit?: number }
        Returns: {
          created_at: string
          detail: string
          id: number
          jobname: string
          message: string
          state: string
        }[]
      }
      price_drop_categories: {
        Args: { p_limit?: number }
        Returns: {
          drops: number
          name_en: string
          name_ro: string
          path: string
        }[]
      }
      price_drop_set_rows: {
        Args: { p_category_path?: string }
        Returns: {
          history_days: number
          lowest_30d: number
          merchant_name: string
          offer_id: number
          percent: number
          period_start: string
          price: number
          product_id: number
          product_image_path: string
          product_slug: string
          product_title: string
        }[]
      }
      price_drops: {
        Args: {
          p_category_path?: string
          p_limit?: number
          p_offset?: number
          p_sort?: string
        }
        Returns: {
          history_days: number
          lowest_30d: number
          merchant_name: string
          offer_id: number
          percent: number
          period_start: string
          price: number
          product_image_path: string
          product_slug: string
          product_title: string
          total_count: number
        }[]
      }
      price_drops_rows: {
        Args: { p_category_path?: string }
        Returns: {
          history_days: number
          lowest_30d: number
          merchant_name: string
          offer_id: number
          percent: number
          period_start: string
          price: number
          product_id: number
          product_image_path: string
          product_slug: string
          product_title: string
        }[]
      }
      product_lowest_30d: { Args: { p_product_id: number }; Returns: number }
      product_offers: {
        Args: { p_product_id: number }
        Returns: {
          availability: string
          currency: string
          has_affiliate: boolean
          history_days: number
          last_seen_at: string
          lowest_30d: number
          merchant_id: number
          merchant_name: string
          merchant_rating: number
          merchant_rating_count: number
          merchant_slug: string
          offer_id: number
          old_price: number
          price: number
          shipping_cost: number
          shipping_days: string
          title: string
          total_price: number
        }[]
      }
      purge_auth_audit_log: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      purge_contact_requests: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      purge_cron_history: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      purge_search_misses: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      purge_view_history: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      recent_price_drops: {
        Args: { p_limit?: number }
        Returns: {
          first_seen_at: string
          lowest_30d: number
          merchant_name: string
          offer_id: number
          old_price: number
          price: number
          product_image_path: string
          product_slug: string
          product_title: string
        }[]
      }
      record_search_miss: { Args: { p_query: string }; Returns: boolean }
      refresh_price_drop_set: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      refresh_product_stats: {
        Args: { p_product_ids: number[] }
        Returns: undefined
      }
      register_click: {
        Args: { p_is_bot?: boolean; p_offer_id: number; p_source?: string }
        Returns: string
      }
      register_push_subscription: {
        Args: { p_auth: string; p_endpoint: string; p_p256dh: string }
        Returns: undefined
      }
      rollup_clicks: { Args: Record<PropertyKey, never>; Returns: undefined }
      rpc_throttle_take: {
        Args: { p_name: string; p_per_minute: number }
        Returns: boolean
      }
      run_price_alerts: { Args: Record<PropertyKey, never>; Returns: number }
      search_facets: {
        Args: { p_category_path?: string; p_query?: string }
        Returns: Json
      }
      search_miss_text: { Args: { p_query: string }; Returns: string }
      search_prefix_tsquery: { Args: { p_query: string }; Returns: unknown }
      search_products: {
        Args: {
          p_brand_ids?: number[]
          p_category_path?: string
          p_free_shipping?: boolean
          p_in_stock?: boolean
          p_limit?: number
          p_merchant_ids?: number[]
          p_offset?: number
          p_price_max?: number
          p_price_min?: number
          p_query?: string
          p_sort?: string
          p_specs?: Json
        }
        Returns: {
          brand_name: string
          category_path: string
          id: number
          image_path: string
          max_price: number
          min_price: number
          offer_count: number
          rank: number
          slug: string
          title: string
          total_count: number
        }[]
      }
      search_synonym_terms: { Args: { p_terms: string[] }; Returns: string[] }
      search_term_tsq: { Args: { p_term: string }; Returns: string }
      search_word_tsq: { Args: { p_word: string }; Returns: string }
      similar_products: {
        Args: { p_limit?: number; p_product_id: number }
        Returns: {
          brand_name: string
          id: number
          image_path: string
          min_price: number
          offer_count: number
          similarity: number
          slug: string
          title: string
        }[]
      }
      slugify: { Args: { p: string }; Returns: string }
      staff_guard: { Args: Record<PropertyKey, never>; Returns: string }
      submit_contact_request: {
        Args: {
          p_category: string
          p_email: string
          p_locale?: string
          p_name: string
          p_reason: string
          p_url?: string
        }
        Returns: number
      }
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
