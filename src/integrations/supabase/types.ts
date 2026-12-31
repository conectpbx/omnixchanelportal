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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      automation_rules: {
        Row: {
          actions: NonNullable<Json>
          case_sensitive: boolean
          conditions: NonNullable<Json>
          created_at: string
          description: string | null
          group_jids: string[]
          id: string
          instance_id: string | null
          is_active: boolean
          keywords: string[]
          match_type: Database["public"]["Enums"]["rule_match_type"]
          name: string
          organization_id: string
          stop_on_match: boolean
          ticket_priority: string
          ticket_subject_template: string
          trigger_name: string
          updated_at: string
          zoho_department_id: string | null
        }
        ComputedFields: never
        Insert: {
          actions?: NonNullable<Json>
          case_sensitive?: boolean
          conditions?: NonNullable<Json>
          created_at?: string
          description?: string | null
          group_jids?: string[]
          id?: string
          instance_id?: string | null
          is_active?: boolean
          keywords?: string[]
          match_type?: Database["public"]["Enums"]["rule_match_type"]
          name: string
          organization_id: string
          stop_on_match?: boolean
          ticket_priority?: string
          ticket_subject_template?: string
          trigger_name?: string
          updated_at?: string
          zoho_department_id?: string | null
        }
        Update: {
          actions?: NonNullable<Json>
          case_sensitive?: boolean
          conditions?: NonNullable<Json>
          created_at?: string
          description?: string | null
          group_jids?: string[]
          id?: string
          instance_id?: string | null
          is_active?: boolean
          keywords?: string[]
          match_type?: Database["public"]["Enums"]["rule_match_type"]
          name?: string
          organization_id?: string
          stop_on_match?: boolean
          ticket_priority?: string
          ticket_subject_template?: string
          trigger_name?: string
          updated_at?: string
          zoho_department_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "automation_rules_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "evolution_instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_rules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_workflow_logs: {
        Row: {
          action: string
          created_at: string
          id: string
          message: string | null
          metadata: NonNullable<Json>
          organization_id: string
          status: string
          workflow_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: string
          message?: string | null
          metadata?: NonNullable<Json>
          organization_id: string
          status?: string
          workflow_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          message?: string | null
          metadata?: NonNullable<Json>
          organization_id?: string
          status?: string
          workflow_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "automation_workflow_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_workflow_logs_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_workflows: {
        Row: {
          created_at: string
          description: string | null
          flow_edges: NonNullable<Json>
          flow_nodes: NonNullable<Json>
          id: string
          is_active: boolean
          last_synced_at: string | null
          n8n_payload: NonNullable<Json>
          n8n_workflow_id: string | null
          name: string
          organization_id: string
          source_of_truth: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          flow_edges?: NonNullable<Json>
          flow_nodes?: NonNullable<Json>
          id?: string
          is_active?: boolean
          last_synced_at?: string | null
          n8n_payload?: NonNullable<Json>
          n8n_workflow_id?: string | null
          name: string
          organization_id: string
          source_of_truth?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          flow_edges?: NonNullable<Json>
          flow_nodes?: NonNullable<Json>
          id?: string
          is_active?: boolean
          last_synced_at?: string | null
          n8n_payload?: NonNullable<Json>
          n8n_workflow_id?: string | null
          name?: string
          organization_id?: string
          source_of_truth?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_workflows_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          instance_id: string
          jid: string
          last_message_at: string | null
          metadata: NonNullable<Json>
          organization_id: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          id?: string
          instance_id: string
          jid: string
          last_message_at?: string | null
          metadata?: NonNullable<Json>
          organization_id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          instance_id?: string
          jid?: string
          last_message_at?: string | null
          metadata?: NonNullable<Json>
          organization_id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      conversation_sessions: {
        Row: {
          contact_id: string | null
          created_at: string
          group_id: string | null
          id: string
          instance_id: string
          last_message_at: string | null
          last_message_id: string | null
          metadata: NonNullable<Json>
          organization_id: string
          remote_jid: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_id?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          instance_id: string
          last_message_at?: string | null
          last_message_id?: string | null
          metadata?: NonNullable<Json>
          organization_id: string
          remote_jid: string
          status?: string
          updated_at?: string
        }
        Update: {
          contact_id?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          instance_id?: string
          last_message_at?: string | null
          last_message_id?: string | null
          metadata?: NonNullable<Json>
          organization_id?: string
          remote_jid?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      event_logs: {
        Row: {
          action: string
          created_at: string
          id: string
          level: Database["public"]["Enums"]["event_level"]
          message: string
          metadata: NonNullable<Json>
          organization_id: string | null
          source: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: string
          level?: Database["public"]["Enums"]["event_level"]
          message: string
          metadata?: NonNullable<Json>
          organization_id?: string | null
          source: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          level?: Database["public"]["Enums"]["event_level"]
          message?: string
          metadata?: NonNullable<Json>
          organization_id?: string | null
          source?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      evolution_instances: {
        Row: {
          api_key: string
          base_url: string
          created_at: string
          evolution_raw: NonNullable<Json>
          id: string
          instance_name: string
          integration: string | null
          last_message_timestamp: string | null
          last_polled_at: string | null
          last_seen_at: string | null
          name: string
          organization_id: string
          owner_jid: string | null
          poll_interval_sec: number
          profile_name: string | null
          profile_picture_url: string | null
          qr_code: string | null
          qr_updated_at: string | null
          server_url: string | null
          status: Database["public"]["Enums"]["instance_status"]
          updated_at: string
          webhook_token: string
        }
        ComputedFields: never
        Insert: {
          api_key: string
          base_url: string
          created_at?: string
          evolution_raw?: NonNullable<Json>
          id?: string
          instance_name: string
          integration?: string | null
          last_message_timestamp?: string | null
          last_polled_at?: string | null
          last_seen_at?: string | null
          name: string
          organization_id: string
          owner_jid?: string | null
          poll_interval_sec?: number
          profile_name?: string | null
          profile_picture_url?: string | null
          qr_code?: string | null
          qr_updated_at?: string | null
          server_url?: string | null
          status?: Database["public"]["Enums"]["instance_status"]
          updated_at?: string
          webhook_token?: string
        }
        Update: {
          api_key?: string
          base_url?: string
          created_at?: string
          evolution_raw?: NonNullable<Json>
          id?: string
          instance_name?: string
          integration?: string | null
          last_message_timestamp?: string | null
          last_polled_at?: string | null
          last_seen_at?: string | null
          name?: string
          organization_id?: string
          owner_jid?: string | null
          poll_interval_sec?: number
          profile_name?: string | null
          profile_picture_url?: string | null
          qr_code?: string | null
          qr_updated_at?: string | null
          server_url?: string | null
          status?: Database["public"]["Enums"]["instance_status"]
          updated_at?: string
          webhook_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "evolution_instances_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      evolution_messages: {
        Row: {
          body: string | null
          created_at: string
          external_id: string
          from_me: boolean
          group_name: string | null
          id: string
          instance_id: string
          is_group: boolean
          message_timestamp: string
          message_type: string
          organization_id: string
          raw: NonNullable<Json>
          remote_jid: string
          sender_jid: string | null
          sender_name: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          external_id: string
          from_me?: boolean
          group_name?: string | null
          id?: string
          instance_id: string
          is_group?: boolean
          message_timestamp?: string
          message_type?: string
          organization_id: string
          raw?: NonNullable<Json>
          remote_jid: string
          sender_jid?: string | null
          sender_name?: string | null
        }
        Update: {
          body?: string | null
          created_at?: string
          external_id?: string
          from_me?: boolean
          group_name?: string | null
          id?: string
          instance_id?: string
          is_group?: boolean
          message_timestamp?: string
          message_type?: string
          organization_id?: string
          raw?: NonNullable<Json>
          remote_jid?: string
          sender_jid?: string | null
          sender_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evolution_messages_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "evolution_instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evolution_messages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      job_queue: {
        Row: {
          attempts: number
          completed_at: string | null
          created_at: string
          error_message: string | null
          id: string
          job_type: string
          max_attempts: number
          organization_id: string | null
          payload: NonNullable<Json>
          scheduled_at: string
          started_at: string | null
          status: Database["public"]["Enums"]["job_status"]
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          job_type: string
          max_attempts?: number
          organization_id?: string | null
          payload?: NonNullable<Json>
          scheduled_at?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["job_status"]
        }
        Update: {
          attempts?: number
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          job_type?: string
          max_attempts?: number
          organization_id?: string | null
          payload?: NonNullable<Json>
          scheduled_at?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["job_status"]
        }
        Relationships: [
          {
            foreignKeyName: "job_queue_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      n8n_integrations: {
        Row: {
          api_key: string
          base_url: string
          created_at: string
          id: string
          is_active: boolean
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_key: string
          base_url: string
          created_at?: string
          id?: string
          is_active?: boolean
          organization_id: string
          updated_at?: string
        }
        Update: {
          api_key?: string
          base_url?: string
          created_at?: string
          id?: string
          is_active?: boolean
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      organization_members: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          plan: Database["public"]["Enums"]["org_plan"]
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          plan?: Database["public"]["Enums"]["org_plan"]
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          plan?: Database["public"]["Enums"]["org_plan"]
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      rule_executions: {
        Row: {
          error_message: string | null
          executed_at: string
          id: string
          matched: boolean
          message_id: string | null
          organization_id: string
          rule_id: string
          ticket_id: string | null
        }
        ComputedFields: never
        Insert: {
          error_message?: string | null
          executed_at?: string
          id?: string
          matched: boolean
          message_id?: string | null
          organization_id: string
          rule_id: string
          ticket_id?: string | null
        }
        Update: {
          error_message?: string | null
          executed_at?: string
          id?: string
          matched?: boolean
          message_id?: string | null
          organization_id?: string
          rule_id?: string
          ticket_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rule_executions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "evolution_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rule_executions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rule_executions_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "automation_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rule_executions_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "zoho_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_events: {
        Row: {
          actor_type: string
          created_at: string
          event_type: string
          id: string
          message: string | null
          metadata: NonNullable<Json>
          organization_id: string
          ticket_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_type?: string
          created_at?: string
          event_type: string
          id?: string
          message?: string | null
          metadata?: NonNullable<Json>
          organization_id: string
          ticket_id?: string | null
        }
        Update: {
          actor_type?: string
          created_at?: string
          event_type?: string
          id?: string
          message?: string | null
          metadata?: NonNullable<Json>
          organization_id?: string
          ticket_id?: string | null
        }
        Relationships: []
      }
      whatsapp_groups: {
        Row: {
          created_at: string
          group_jid: string
          id: string
          instance_id: string
          last_message_at: string | null
          metadata: NonNullable<Json>
          name: string | null
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_jid: string
          id?: string
          instance_id: string
          last_message_at?: string | null
          metadata?: NonNullable<Json>
          name?: string | null
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          group_jid?: string
          id?: string
          instance_id?: string
          last_message_at?: string | null
          metadata?: NonNullable<Json>
          name?: string | null
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      zoho_integrations: {
        Row: {
          access_token: string | null
          created_at: string
          data_center: string
          default_department_id: string | null
          id: string
          is_active: boolean
          org_id: string
          organization_id: string
          refresh_token: string
          token_expires_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          created_at?: string
          data_center?: string
          default_department_id?: string | null
          id?: string
          is_active?: boolean
          org_id: string
          organization_id: string
          refresh_token: string
          token_expires_at?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          created_at?: string
          data_center?: string
          default_department_id?: string | null
          id?: string
          is_active?: boolean
          org_id?: string
          organization_id?: string
          refresh_token?: string
          token_expires_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "zoho_integrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      zoho_tickets: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          organization_id: string
          rule_id: string | null
          status: Database["public"]["Enums"]["ticket_status"]
          subject: string
          updated_at: string
          zoho_ticket_id: string | null
          zoho_ticket_number: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          organization_id: string
          rule_id?: string | null
          status?: Database["public"]["Enums"]["ticket_status"]
          subject: string
          updated_at?: string
          zoho_ticket_id?: string | null
          zoho_ticket_number?: string | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          organization_id?: string
          rule_id?: string | null
          status?: Database["public"]["Enums"]["ticket_status"]
          subject?: string
          updated_at?: string
          zoho_ticket_id?: string | null
          zoho_ticket_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "zoho_tickets_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "evolution_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "zoho_tickets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "zoho_tickets_rule_fk"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "automation_rules"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _org_id: string
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_org_member: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      is_super_admin: { Args: { _user_id: string }; Returns: boolean }
      user_org_ids: { Args: { _user_id: string }; Returns: string[] }
    }
    Enums: {
      app_role: "super_admin" | "owner" | "admin" | "agent" | "viewer"
      event_level: "info" | "warning" | "error" | "critical"
      instance_status: "disconnected" | "connecting" | "connected" | "error"
      job_status: "pending" | "processing" | "completed" | "failed"
      org_plan: "trial" | "starter" | "pro" | "enterprise"
      rule_match_type: "any_keyword" | "all_keywords" | "regex"
      ticket_status: "pending" | "created" | "failed"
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
      app_role: ["super_admin", "owner", "admin", "agent", "viewer"],
      event_level: ["info", "warning", "error", "critical"],
      instance_status: ["disconnected", "connecting", "connected", "error"],
      job_status: ["pending", "processing", "completed", "failed"],
      org_plan: ["trial", "starter", "pro", "enterprise"],
      rule_match_type: ["any_keyword", "all_keywords", "regex"],
      ticket_status: ["pending", "created", "failed"],
    },
  },
} as const
