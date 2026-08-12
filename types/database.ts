export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          name: string;
          email: string;
          role: 'user' | 'collector' | 'admin';
          phone: string | null;
          eco_points: number;
          lat: number | null;
          lng: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          name: string;
          email: string;
          role?: 'user' | 'collector' | 'admin';
          phone?: string | null;
          eco_points?: number;
          lat?: number | null;
          lng?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          email?: string;
          role?: 'user' | 'collector' | 'admin';
          phone?: string | null;
          eco_points?: number;
          lat?: number | null;
          lng?: number | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      smart_bins: {
        Row: {
          id: string;
          name: string;
          address: string;
          latitude: number;
          longitude: number;
          type: 'public' | 'residential';
          fill_level: number;
          capacity: number;
          battery_level: number | null;
          temperature: number | null;
          waste_types: ('organic' | 'recyclable' | 'hazardous' | 'general')[] | null;
          status: 'active' | 'maintenance' | 'full';
          last_emptied: string | null;
          last_updated: string;
          created_at: string;
        };
        Insert: {
          id: string;
          name: string;
          address: string;
          latitude: number;
          longitude: number;
          type?: 'public' | 'residential';
          fill_level?: number;
          capacity?: number;
          battery_level?: number | null;
          temperature?: number | null;
          waste_types?: ('organic' | 'recyclable' | 'hazardous' | 'general')[] | null;
          status?: 'active' | 'maintenance' | 'full';
          last_emptied?: string | null;
        };
        Update: {
          fill_level?: number;
          battery_level?: number | null;
          temperature?: number | null;
          status?: 'active' | 'maintenance' | 'full';
          last_emptied?: string | null;
          last_updated?: string;
        };
        Relationships: [];
      };
      pickup_requests: {
        Row: {
          id: string;
          user_id: string;
          user_name: string;
          latitude: number;
          longitude: number;
          address: string;
          waste_type: 'organic' | 'recyclable' | 'hazardous' | 'general';
          estimated_weight: number;
          photo_url: string | null;
          status: 'pending' | 'assigned' | 'in-progress' | 'completed' | 'cancelled';
          collector_id: string | null;
          collector_name: string | null;
          priority: 'low' | 'medium' | 'high';
          created_at: string;
          scheduled_at: string | null;
          completed_at: string | null;
        };
        Insert: {
          user_id: string;
          user_name: string;
          latitude: number;
          longitude: number;
          address: string;
          waste_type?: 'organic' | 'recyclable' | 'hazardous' | 'general';
          estimated_weight: number;
          photo_url?: string | null;
          status?: 'pending' | 'assigned' | 'in-progress' | 'completed' | 'cancelled';
          priority?: 'low' | 'medium' | 'high';
        };
        Update: {
          status?: 'pending' | 'assigned' | 'in-progress' | 'completed' | 'cancelled';
          collector_id?: string | null;
          collector_name?: string | null;
          completed_at?: string | null;
        };
        Relationships: [];
      };
      tasks: {
        Row: {
          id: string;
          type: 'pickup-request' | 'smart-bin-alert';
          pickup_request_id: string | null;
          smart_bin_id: string | null;
          latitude: number;
          longitude: number;
          address: string;
          description: string;
          priority: 'low' | 'medium' | 'high';
          status: 'new' | 'in-progress' | 'completed';
          created_at: string;
          accepted_at: string | null;
          completed_at: string | null;
          proof_url: string | null;
          before_proof_url: string | null;
          after_proof_url: string | null;
        };
        Insert: {
          type: 'pickup-request' | 'smart-bin-alert';
          pickup_request_id?: string | null;
          smart_bin_id?: string | null;
          latitude: number;
          longitude: number;
          address: string;
          description: string;
          priority?: 'low' | 'medium' | 'high';
          status?: 'new' | 'in-progress' | 'completed';
          accepted_at?: string | null;
          proof_url?: string | null;
          before_proof_url?: string | null;
          after_proof_url?: string | null;
        };
        Update: {
          status?: 'new' | 'in-progress' | 'completed';
          accepted_at?: string | null;
          completed_at?: string | null;
          proof_url?: string | null;
          before_proof_url?: string | null;
          after_proof_url?: string | null;
        };
        Relationships: [];
      };
      complaints: {
        Row: {
          id: string;
          user_id: string;
          user_name: string | null;
          description: string;
          photo_url: string | null;
          status: string;
          admin_reply: string | null;
          created_at: string;
          resolved_at: string | null;
        };
        Insert: {
          user_id: string;
          user_name?: string | null;
          description: string;
          photo_url?: string | null;
          status?: string;
          admin_reply?: string | null;
          resolved_at?: string | null;
        };
        Update: {
          status?: string;
          resolved_at?: string | null;
          photo_url?: string | null;
          admin_reply?: string | null;
        };
        Relationships: [];
      };
      admin_driver_messages: {
        Row: {
          id: string;
          admin_id: string | null;
          driver_id: string | null;
          message: string;
          created_at: string;
          read_at: string | null;
        };
        Insert: {
          id?: string;
          admin_id?: string | null;
          driver_id?: string | null;
          message: string;
          created_at?: string;
          read_at?: string | null;
        };
        Update: {
          message?: string;
          read_at?: string | null;
          driver_id?: string | null;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: {
      user_role: 'user' | 'collector' | 'admin';
      task_type: 'pickup-request' | 'smart-bin-alert';
      task_status: 'new' | 'in-progress' | 'completed';
      priority_level: 'low' | 'medium' | 'high';
    };
    CompositeTypes: Record<string, never>;
  };
}
