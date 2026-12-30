// Code generated from packages/contracts/openapi.json; DO NOT EDIT.
// Author: yunnuo <ymz@ebox.vip>
export const constraints = {
  "Profile": {
    "type": "string",
    "enum": [
      "web-platform",
      "web-standalone",
      "desktop",
      "cli"
    ]
  },
  "ExecuteInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "text"
    ],
    "properties": {
      "text": {
        "type": "string",
        "minLength": 1,
        "maxLength": 65536,
        "x-max-utf8-bytes": 65536
      }
    }
  },
  "ExecuteOutput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "characters",
      "words",
      "lines",
      "bytes",
      "sha256"
    ],
    "properties": {
      "characters": {
        "type": "integer"
      },
      "words": {
        "type": "integer"
      },
      "lines": {
        "type": "integer"
      },
      "bytes": {
        "type": "integer"
      },
      "sha256": {
        "type": "string"
      }
    }
  },
  "Capabilities": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "execute",
      "api_docs",
      "database",
      "installation",
      "authentication",
      "license",
      "updater",
      "settings",
      "features"
    ],
    "properties": {
      "execute": {
        "type": "boolean"
      },
      "api_docs": {
        "type": "boolean"
      },
      "database": {
        "type": "boolean"
      },
      "installation": {
        "type": "boolean"
      },
      "authentication": {
        "type": "boolean"
      },
      "license": {
        "type": "boolean"
      },
      "updater": {
        "type": "boolean"
      },
      "settings": {
        "type": "boolean"
      },
      "features": {
        "type": "object",
        "additionalProperties": {
          "type": "boolean"
        }
      }
    }
  },
  "Bootstrap": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "profile",
      "version",
      "commit",
      "build_time",
      "stage",
      "deployment_kind",
      "capabilities",
      "installed",
      "site_name",
      "admin_path"
    ],
    "properties": {
      "profile": {
        "$ref": "#/components/schemas/Profile"
      },
      "version": {
        "type": "string"
      },
      "commit": {
        "type": "string"
      },
      "build_time": {
        "type": "string"
      },
      "stage": {
        "type": "string"
      },
      "deployment_kind": {
        "type": "string"
      },
      "capabilities": {
        "$ref": "#/components/schemas/Capabilities"
      },
      "installed": {
        "type": "boolean"
      },
      "site_name": {
        "type": "string"
      },
      "home_enabled": {
        "type": "boolean"
      },
      "admin_path": {
        "type": "string"
      },
      "workspace_home": {
        "type": "string"
      },
      "current_user": {
        "$ref": "#/components/schemas/User"
      },
      "csrf_token": {
        "type": "string"
      },
      "site_description": {
        "type": "string"
      },
      "site_copyright": {
        "type": "string"
      },
      "site_icp_number": {
        "type": "string"
      },
      "site_icp_url": {
        "type": "string"
      },
      "branding": {
        "$ref": "#/components/schemas/Branding"
      },
      "identity_realm": {
        "type": "string",
        "enum": [
          "user",
          "administrator"
        ]
      },
      "site_police_number": {
        "type": "string"
      },
      "site_footer_html": {
        "type": "string"
      },
      "maintenance_enabled": {
        "type": "boolean"
      },
      "maintenance_message": {
        "type": "string"
      },
      "mfa_pending": {
        "type": "boolean"
      },
      "mfa_enrollment_required": {
        "type": "boolean"
      },
      "navigation": {
        "$ref": "#/components/schemas/Navigation"
      }
    }
  },
  "BootstrapResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/Bootstrap"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "ExecuteResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/ExecuteOutput"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "ErrorResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "request_id": {
        "type": "string"
      },
      "fields": {
        "type": "object",
        "additionalProperties": {
          "type": "string"
        }
      }
    }
  },
  "Health": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "status"
    ],
    "properties": {
      "status": {
        "type": "string"
      }
    }
  },
  "HealthResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/Health"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "DatabaseInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "driver",
      "dsn"
    ],
    "properties": {
      "driver": {
        "type": "string",
        "enum": [
          "sqlite",
          "postgres",
          "mysql"
        ]
      },
      "dsn": {
        "type": "string",
        "maxLength": 4096
      },
      "host": {
        "type": "string",
        "maxLength": 253
      },
      "port": {
        "type": "integer",
        "minimum": 1,
        "maximum": 65535
      },
      "name": {
        "type": "string",
        "maxLength": 63
      },
      "username": {
        "type": "string",
        "maxLength": 128
      },
      "password": {
        "type": "string",
        "maxLength": 1024
      },
      "tls": {
        "type": "boolean"
      },
      "tls_verify": {
        "type": "boolean"
      }
    }
  },
  "EnvironmentCheck": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "ok",
      "detail"
    ],
    "properties": {
      "name": {
        "type": "string"
      },
      "ok": {
        "type": "boolean"
      },
      "detail": {
        "type": "string"
      }
    }
  },
  "InstallStatus": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "status",
      "profile",
      "database_options",
      "checks"
    ],
    "properties": {
      "status": {
        "type": "string"
      },
      "profile": {
        "$ref": "#/components/schemas/Profile"
      },
      "database_options": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "checks": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/EnvironmentCheck"
        }
      },
      "enabled_profiles": {
        "type": "array",
        "uniqueItems": true,
        "items": {
          "$ref": "#/components/schemas/Profile"
        }
      }
    }
  },
  "InstallInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "profile",
      "database",
      "site_name",
      "base_url",
      "admin_username",
      "admin_email",
      "admin_password"
    ],
    "properties": {
      "profile": {
        "$ref": "#/components/schemas/Profile"
      },
      "database": {
        "$ref": "#/components/schemas/DatabaseInput"
      },
      "site_name": {
        "type": "string"
      },
      "base_url": {
        "type": "string"
      },
      "admin_username": {
        "type": "string"
      },
      "admin_email": {
        "type": "string"
      },
      "admin_password": {
        "type": "string"
      },
      "reset_database": {
        "type": "boolean"
      },
      "database_confirmation": {
        "type": "string",
        "maxLength": 63
      }
    }
  },
  "InstallResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "profile",
      "site_url",
      "admin_url",
      "settings_url"
    ],
    "properties": {
      "profile": {
        "$ref": "#/components/schemas/Profile"
      },
      "site_url": {
        "type": "string"
      },
      "admin_url": {
        "type": "string"
      },
      "settings_url": {
        "type": "string"
      }
    }
  },
  "User": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "username",
      "email",
      "status",
      "roles",
      "permissions",
      "created_at",
      "last_login_at",
      "totp_enabled",
      "version"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "username": {
        "type": "string"
      },
      "email": {
        "type": "string"
      },
      "phone": {
        "type": "string"
      },
      "display_name": {
        "type": "string"
      },
      "role_names": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "status": {
        "type": "string"
      },
      "roles": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "permissions": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "created_at": {
        "type": "integer"
      },
      "last_login_at": {
        "type": "integer"
      },
      "totp_enabled": {
        "type": "boolean"
      },
      "credentials_protected": {
        "type": "boolean"
      },
      "department_id": {
        "type": "string",
        "maxLength": 64
      },
      "menu_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "action_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "operation_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "login_methods": {
        "type": "array",
        "items": {
          "type": "string",
          "enum": [
            "local_password",
            "enterprise_sso"
          ]
        },
        "uniqueItems": true
      },
      "post_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "version": {
        "type": "integer",
        "minimum": 1
      },
      "department_name": {
        "type": "string"
      },
      "post_names": {
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    }
  },
  "UserList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "page",
      "page_size"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/User"
        }
      },
      "total": {
        "type": "integer"
      },
      "page": {
        "type": "integer"
      },
      "page_size": {
        "type": "integer"
      }
    }
  },
  "UserCreate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "username",
      "email",
      "password"
    ],
    "properties": {
      "username": {
        "type": "string",
        "minLength": 3,
        "maxLength": 64,
        "pattern": "^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$"
      },
      "email": {
        "type": "string",
        "format": "email",
        "maxLength": 254
      },
      "password": {
        "type": "string",
        "minLength": 12,
        "maxLength": 128
      },
      "phone": {
        "type": "string",
        "maxLength": 21,
        "pattern": "^(?:\\+?[0-9]{5,20})?$"
      },
      "display_name": {
        "type": "string",
        "maxLength": 80
      },
      "role": {
        "type": "string",
        "maxLength": 64
      },
      "department_id": {
        "type": "string",
        "maxLength": 64
      },
      "post_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "role_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "minItems": 1,
        "maxItems": 64,
        "uniqueItems": true
      }
    }
  },
  "UserUpdate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "status",
      "version"
    ],
    "properties": {
      "role": {
        "type": "string",
        "maxLength": 64
      },
      "status": {
        "type": "string"
      },
      "email": {
        "type": "string",
        "format": "email",
        "maxLength": 254
      },
      "display_name": {
        "type": "string",
        "maxLength": 80
      },
      "department_id": {
        "type": "string",
        "maxLength": 64
      },
      "post_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "role_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "minItems": 1,
        "maxItems": 64,
        "uniqueItems": true
      },
      "version": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "AdminPasswordResetInput": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "password": {
        "type": "string",
        "minLength": 12,
        "maxLength": 128,
        "x-max-utf8-bytes": 128
      }
    }
  },
  "AdminPasswordReset": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "password"
    ],
    "properties": {
      "password": {
        "type": "string"
      }
    }
  },
  "AdminPasswordResetResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AdminPasswordReset"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "LoginInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "username",
      "password",
      "captcha_id",
      "captcha_answer"
    ],
    "properties": {
      "username": {
        "type": "string",
        "minLength": 1,
        "maxLength": 254
      },
      "password": {
        "type": "string",
        "minLength": 1,
        "maxLength": 128
      },
      "captcha_id": {
        "type": "string"
      },
      "captcha_answer": {
        "type": "string"
      },
      "human_check_token": {
        "type": "string",
        "maxLength": 4096
      },
      "human_check_randstr": {
        "type": "string",
        "maxLength": 128
      }
    }
  },
  "Session": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "user",
      "csrf_token",
      "expires_at"
    ],
    "properties": {
      "user": {
        "$ref": "#/components/schemas/User"
      },
      "csrf_token": {
        "type": "string"
      },
      "expires_at": {
        "type": "integer"
      },
      "mfa_pending": {
        "type": "boolean"
      }
    }
  },
  "Captcha": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "image"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "image": {
        "type": "string"
      }
    }
  },
  "AuditEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "actor_id",
      "action",
      "created_at",
      "actor_name",
      "realm",
      "target",
      "detail",
      "ip_address"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "actor_id": {
        "type": "string"
      },
      "action": {
        "type": "string"
      },
      "created_at": {
        "type": "integer"
      },
      "actor_name": {
        "type": "string"
      },
      "realm": {
        "type": "string"
      },
      "target": {
        "type": "string"
      },
      "detail": {
        "type": "string"
      },
      "ip_address": {
        "type": "string"
      }
    }
  },
  "Dashboard": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "total_users",
      "today_new_users",
      "active_users_7d",
      "audit",
      "activity_7d",
      "days",
      "generated_at",
      "new_users",
      "previous_new_users",
      "events",
      "previous_events",
      "attention",
      "previous_attention",
      "activity",
      "top_actions",
      "audit_total",
      "page",
      "page_size"
    ],
    "properties": {
      "total_users": {
        "type": "integer"
      },
      "today_new_users": {
        "type": "integer"
      },
      "active_users_7d": {
        "type": "integer"
      },
      "audit": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/AuditEntry"
        }
      },
      "activity_7d": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ActivityDay"
        }
      },
      "days": {
        "type": "integer"
      },
      "generated_at": {
        "type": "integer",
        "minimum": 0
      },
      "new_users": {
        "type": "integer",
        "minimum": 0
      },
      "previous_new_users": {
        "type": "integer",
        "minimum": 0
      },
      "events": {
        "type": "integer",
        "minimum": 0
      },
      "previous_events": {
        "type": "integer",
        "minimum": 0
      },
      "attention": {
        "type": "integer",
        "minimum": 0
      },
      "previous_attention": {
        "type": "integer",
        "minimum": 0
      },
      "activity": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DashboardActivity"
        }
      },
      "top_actions": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DashboardAction"
        }
      },
      "audit_total": {
        "type": "integer",
        "minimum": 0
      },
      "page": {
        "type": "integer",
        "minimum": 0
      },
      "page_size": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "SettingEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "key",
      "value",
      "value_type",
      "group",
      "label",
      "sensitive"
    ],
    "properties": {
      "key": {
        "type": "string"
      },
      "value": {
        "type": "string"
      },
      "value_type": {
        "type": "string"
      },
      "group": {
        "type": "string"
      },
      "label": {
        "type": "string"
      },
      "sensitive": {
        "type": "boolean"
      },
      "configured": {
        "type": "boolean"
      },
      "label_en": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "description_en": {
        "type": "string"
      },
      "multiline": {
        "type": "boolean"
      },
      "options": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/SettingOption"
        }
      }
    }
  },
  "Settings": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/SettingEntry"
        }
      },
      "groups": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/SettingGroup"
        }
      }
    }
  },
  "SettingChange": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "key",
      "value"
    ],
    "properties": {
      "key": {
        "type": "string"
      },
      "value": {
        "type": "string"
      },
      "clear": {
        "type": "boolean"
      }
    }
  },
  "SettingPatch": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "changes"
    ],
    "properties": {
      "changes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/SettingChange"
        },
        "minItems": 1,
        "maxItems": 100
      }
    }
  },
  "ActionResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "success"
    ],
    "properties": {
      "success": {
        "type": "boolean"
      }
    }
  },
  "InstallStatusResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/InstallStatus"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "InstallResultResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/InstallResult"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "UserResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/User"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "UserListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/UserList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "SessionResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/Session"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "CaptchaResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/Captcha"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "DashboardResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/Dashboard"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "SettingsResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/Settings"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "ActionResultResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/ActionResult"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "AuthPolicy": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "registration_enabled",
      "reset_enabled",
      "login_captcha",
      "register_captcha",
      "mail_ready",
      "email_login_enabled",
      "email_verification_required",
      "phone_required",
      "human_check_enabled",
      "human_check_provider"
    ],
    "properties": {
      "registration_enabled": {
        "type": "boolean"
      },
      "reset_enabled": {
        "type": "boolean"
      },
      "login_captcha": {
        "type": "boolean"
      },
      "register_captcha": {
        "type": "boolean"
      },
      "mail_ready": {
        "type": "boolean"
      },
      "email_login_enabled": {
        "type": "boolean"
      },
      "email_verification_required": {
        "type": "boolean"
      },
      "phone_required": {
        "type": "boolean"
      },
      "human_check_enabled": {
        "type": "boolean"
      },
      "human_check_provider": {
        "type": "string",
        "enum": [
          "turnstile",
          "tencent",
          "alibaba"
        ]
      },
      "human_check_site_key": {
        "type": "string"
      },
      "human_check_region": {
        "type": "string"
      },
      "human_check_prefix": {
        "type": "string"
      }
    }
  },
  "RegisterInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "username",
      "email",
      "password",
      "captcha_id",
      "captcha_answer"
    ],
    "properties": {
      "username": {
        "type": "string",
        "minLength": 3,
        "maxLength": 64,
        "pattern": "^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$"
      },
      "email": {
        "type": "string",
        "format": "email",
        "maxLength": 254
      },
      "password": {
        "type": "string",
        "minLength": 12,
        "maxLength": 128
      },
      "phone": {
        "type": "string",
        "maxLength": 21,
        "pattern": "^(?:\\+?[0-9]{5,20})?$"
      },
      "human_check_token": {
        "type": "string",
        "maxLength": 4096
      },
      "human_check_randstr": {
        "type": "string",
        "maxLength": 128
      },
      "captcha_id": {
        "type": "string"
      },
      "captcha_answer": {
        "type": "string"
      }
    }
  },
  "EmailRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "email"
    ],
    "properties": {
      "email": {
        "type": "string",
        "format": "email",
        "maxLength": 254,
        "minLength": 3
      },
      "captcha_id": {
        "type": "string"
      },
      "captcha_answer": {
        "type": "string"
      },
      "human_check_token": {
        "type": "string",
        "maxLength": 4096
      },
      "human_check_randstr": {
        "type": "string",
        "maxLength": 128
      }
    }
  },
  "TokenInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "token"
    ],
    "properties": {
      "token": {
        "type": "string"
      }
    }
  },
  "ResetInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "token",
      "password"
    ],
    "properties": {
      "token": {
        "type": "string"
      },
      "password": {
        "type": "string"
      }
    }
  },
  "MailTestInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "recipient"
    ],
    "properties": {
      "recipient": {
        "type": "string",
        "format": "email",
        "maxLength": 254,
        "minLength": 3
      }
    }
  },
  "MailJob": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "state",
      "attempts",
      "created_at",
      "available_at",
      "last_error"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "state": {
        "type": "string"
      },
      "attempts": {
        "type": "integer"
      },
      "created_at": {
        "type": "integer"
      },
      "available_at": {
        "type": "integer"
      },
      "last_error": {
        "type": "string"
      },
      "channel": {
        "type": "string",
        "enum": [
          "email",
          "wecom",
          "webhook"
        ]
      }
    }
  },
  "MailJobList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "total": {
        "type": "integer",
        "minimum": 0
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MailJob"
        }
      }
    }
  },
  "AuthPolicyResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AuthPolicy"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "MailJobListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/MailJobList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "EmailChallenge": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "challenge_id",
      "expires_in",
      "retry_after"
    ],
    "properties": {
      "challenge_id": {
        "type": "string"
      },
      "expires_in": {
        "type": "integer"
      },
      "retry_after": {
        "type": "integer"
      },
      "registration_complete": {
        "type": "boolean"
      }
    }
  },
  "EmailCodeInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "challenge_id",
      "code",
      "password"
    ],
    "properties": {
      "challenge_id": {
        "type": "string"
      },
      "code": {
        "type": "string",
        "pattern": "^[0-9]{6}$",
        "minLength": 6,
        "maxLength": 6
      },
      "password": {
        "type": "string"
      }
    }
  },
  "MailTemplate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "purpose",
      "subject",
      "html",
      "text",
      "body",
      "customized",
      "variables"
    ],
    "properties": {
      "purpose": {
        "type": "string"
      },
      "subject": {
        "type": "string"
      },
      "html": {
        "type": "string"
      },
      "text": {
        "type": "string"
      },
      "body": {
        "type": "string"
      },
      "customized": {
        "type": "boolean"
      },
      "variables": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MailTemplateVariable"
        }
      }
    }
  },
  "MailTemplateList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MailTemplate"
        }
      }
    }
  },
  "EmailChallengeResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/EmailChallenge"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "MailTemplateListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/MailTemplateList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "PermissionDefinition": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "description",
      "group",
      "assignable",
      "governance",
      "super_admin"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "group": {
        "type": "string"
      },
      "assignable": {
        "type": "boolean"
      },
      "governance": {
        "type": "boolean"
      },
      "super_admin": {
        "type": "boolean"
      }
    }
  },
  "Role": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "code",
      "name",
      "builtin",
      "description",
      "sort",
      "enabled",
      "permissions",
      "user_count",
      "realm",
      "data_scope",
      "department_ids",
      "menu_ids",
      "action_ids",
      "operation_ids",
      "version",
      "created_at",
      "updated_at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "code": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "pattern": "^[A-Z0-9][A-Z0-9_-]*$"
      },
      "name": {
        "type": "string"
      },
      "builtin": {
        "type": "boolean"
      },
      "description": {
        "type": "string",
        "maxLength": 500
      },
      "sort": {
        "type": "integer"
      },
      "enabled": {
        "type": "boolean"
      },
      "permissions": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "user_count": {
        "type": "integer"
      },
      "realm": {
        "type": "string",
        "enum": [
          "user",
          "administrator"
        ]
      },
      "data_scope": {
        "type": "string",
        "enum": [
          "all",
          "dept",
          "dept_and_below",
          "custom",
          "self"
        ]
      },
      "department_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        }
      },
      "menu_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "action_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "operation_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "version": {
        "type": "integer",
        "minimum": 1
      },
      "created_at": {
        "type": "integer"
      },
      "updated_at": {
        "type": "integer"
      }
    }
  },
  "RoleList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "permissions"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Role"
        }
      },
      "permissions": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PermissionDefinition"
        }
      }
    }
  },
  "RoleOption": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "assignable"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "assignable": {
        "type": "boolean"
      }
    }
  },
  "RoleOptions": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/RoleOption"
        }
      }
    }
  },
  "RoleResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/Role"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "RoleListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/RoleList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "RoleOptionsResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/RoleOptions"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "OIDCInfo": {
    "type": "object",
    "required": [
      "enabled",
      "provider_name",
      "callback_url",
      "linked",
      "issuer",
      "has_local_password"
    ],
    "properties": {
      "enabled": {
        "type": "boolean"
      },
      "provider_name": {
        "type": "string"
      },
      "callback_url": {
        "type": "string"
      },
      "linked": {
        "type": "boolean"
      },
      "issuer": {
        "type": "string"
      },
      "has_local_password": {
        "type": "boolean"
      }
    }
  },
  "OIDCPasswordInput": {
    "type": "object",
    "required": [
      "password"
    ],
    "properties": {
      "password": {
        "type": "string",
        "maxLength": 128
      }
    }
  },
  "OIDCStart": {
    "type": "object",
    "required": [
      "authorization_url"
    ],
    "properties": {
      "authorization_url": {
        "type": "string"
      }
    }
  },
  "OIDCInfoResponse": {
    "type": "object",
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/OIDCInfo"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "OIDCStartResponse": {
    "type": "object",
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/OIDCStart"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "OIDCBindLoginInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "state",
      "email",
      "password"
    ],
    "properties": {
      "state": {
        "type": "string",
        "minLength": 43,
        "maxLength": 43
      },
      "email": {
        "type": "string",
        "format": "email",
        "maxLength": 254
      },
      "password": {
        "type": "string",
        "minLength": 12,
        "maxLength": 128
      }
    }
  },
  "OIDCBindLoginResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "request_id",
      "data"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "request_id": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/Session"
      }
    }
  },
  "OIDCCheckInfo": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "authorization_url",
      "token_url",
      "jwks_url",
      "userinfo_url"
    ],
    "properties": {
      "authorization_url": {
        "type": "string"
      },
      "token_url": {
        "type": "string"
      },
      "userinfo_url": {
        "type": "string"
      },
      "jwks_url": {
        "type": "string"
      }
    }
  },
  "OIDCCheckInfoResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "request_id",
      "data"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "request_id": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/OIDCCheckInfo"
      }
    }
  },
  "Branding": {
    "type": "object",
    "required": [
      "logo",
      "logo_dark",
      "favicon"
    ],
    "additionalProperties": false,
    "properties": {
      "logo": {
        "type": "string",
        "maxLength": 400000
      },
      "logo_dark": {
        "type": "string",
        "maxLength": 400000
      },
      "favicon": {
        "type": "string",
        "maxLength": 400000
      },
      "accent": {
        "type": "string",
        "pattern": "^#[0-9a-f]{6}$"
      },
      "display_mode": {
        "type": "string",
        "enum": [
          "icon-title",
          "wordmark"
        ]
      }
    }
  },
  "BrandingInput": {
    "type": "object",
    "required": [
      "slot",
      "content"
    ],
    "additionalProperties": false,
    "properties": {
      "slot": {
        "type": "string",
        "enum": [
          "logo",
          "logo_dark",
          "favicon",
          "accent"
        ]
      },
      "content": {
        "type": "string",
        "maxLength": 682668
      }
    }
  },
  "BrandingResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/Branding"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "DatabaseCheck": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "success",
      "database_name",
      "table_count",
      "initialized"
    ],
    "properties": {
      "success": {
        "type": "boolean"
      },
      "database_name": {
        "type": "string"
      },
      "table_count": {
        "type": "integer"
      },
      "initialized": {
        "type": "boolean"
      },
      "reset_allowed": {
        "type": "boolean"
      }
    }
  },
  "DatabaseCheckResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/DatabaseCheck"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "ChangePasswordInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "current_password",
      "password"
    ],
    "properties": {
      "current_password": {
        "type": "string",
        "minLength": 1,
        "maxLength": 128
      },
      "password": {
        "type": "string",
        "minLength": 12,
        "maxLength": 128,
        "x-max-utf8-bytes": 128
      }
    }
  },
  "AuditLogList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "page",
      "page_size",
      "actions"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/AuditEntry"
        }
      },
      "total": {
        "type": "integer"
      },
      "page": {
        "type": "integer"
      },
      "page_size": {
        "type": "integer"
      },
      "actions": {
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    }
  },
  "AuditLogResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AuditLogList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "StorageLocation": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "provider",
      "endpoint",
      "bucket",
      "region",
      "prefix",
      "path_style",
      "configured",
      "tested",
      "active",
      "file_count",
      "created_at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "name": {
        "type": "string",
        "maxLength": 100,
        "minLength": 1
      },
      "provider": {
        "type": "string",
        "enum": [
          "local",
          "minio",
          "s3",
          "oss",
          "cos"
        ]
      },
      "endpoint": {
        "type": "string",
        "maxLength": 2048
      },
      "bucket": {
        "type": "string",
        "maxLength": 255
      },
      "region": {
        "type": "string",
        "maxLength": 64
      },
      "prefix": {
        "type": "string",
        "maxLength": 255
      },
      "path_style": {
        "type": "boolean"
      },
      "configured": {
        "type": "boolean"
      },
      "tested": {
        "type": "boolean"
      },
      "active": {
        "type": "boolean"
      },
      "file_count": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "created_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      }
    }
  },
  "StorageLocationInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "provider",
      "endpoint",
      "bucket",
      "region",
      "prefix",
      "path_style",
      "access_key",
      "secret_key"
    ],
    "properties": {
      "name": {
        "type": "string",
        "maxLength": 100,
        "minLength": 1
      },
      "provider": {
        "type": "string",
        "enum": [
          "local",
          "minio",
          "s3",
          "oss",
          "cos"
        ]
      },
      "endpoint": {
        "type": "string",
        "maxLength": 2048
      },
      "bucket": {
        "type": "string",
        "maxLength": 255
      },
      "region": {
        "type": "string",
        "maxLength": 64
      },
      "prefix": {
        "type": "string",
        "maxLength": 255
      },
      "path_style": {
        "type": "boolean"
      },
      "access_key": {
        "type": "string",
        "maxLength": 1024
      },
      "secret_key": {
        "type": "string",
        "maxLength": 4096
      }
    }
  },
  "StorageLocationList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "active_id"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/StorageLocation"
        }
      },
      "active_id": {
        "type": "string",
        "maxLength": 64
      }
    }
  },
  "StorageTargetInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "location_id"
    ],
    "properties": {
      "location_id": {
        "type": "string",
        "maxLength": 64,
        "minLength": 1
      }
    }
  },
  "StorageMaintenanceInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "origin"
    ],
    "properties": {
      "origin": {
        "type": "string",
        "maxLength": 2048,
        "format": "uri"
      }
    }
  },
  "FileEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "file_id",
      "original_name",
      "storage_type",
      "location_id",
      "mime_type",
      "size",
      "creator_id",
      "creator_realm",
      "created_at",
      "expires_at",
      "state",
      "capabilities"
    ],
    "properties": {
      "file_id": {
        "type": "string",
        "maxLength": 80
      },
      "original_name": {
        "type": "string",
        "maxLength": 255
      },
      "storage_type": {
        "type": "string",
        "enum": [
          "local",
          "minio",
          "s3",
          "oss",
          "cos"
        ]
      },
      "location_id": {
        "type": "string",
        "maxLength": 64
      },
      "mime_type": {
        "type": "string",
        "maxLength": 255
      },
      "size": {
        "type": "integer",
        "minimum": 0,
        "maximum": 68719476736
      },
      "creator_id": {
        "type": "string",
        "maxLength": 64
      },
      "creator_realm": {
        "type": "string",
        "maxLength": 16
      },
      "created_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "expires_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "state": {
        "type": "string",
        "enum": [
          "pending",
          "copying",
          "ready",
          "deleted"
        ]
      },
      "capabilities": {
        "$ref": "#/components/schemas/FileCapabilities"
      }
    }
  },
  "FileList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "page",
      "page_size"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/FileEntry"
        }
      },
      "total": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "page": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      },
      "page_size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 50
      }
    }
  },
  "FileUploadInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "original_name",
      "mime_type",
      "size"
    ],
    "properties": {
      "original_name": {
        "type": "string",
        "maxLength": 255,
        "minLength": 1
      },
      "mime_type": {
        "type": "string",
        "maxLength": 255,
        "minLength": 1
      },
      "size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 68719476736
      },
      "upload_path": {
        "type": "string",
        "maxLength": 200
      }
    }
  },
  "FileUploadGrant": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "file_id",
      "url",
      "method",
      "headers",
      "fields",
      "direct",
      "expires_at"
    ],
    "properties": {
      "file_id": {
        "type": "string",
        "maxLength": 80
      },
      "url": {
        "type": "string",
        "maxLength": 8192
      },
      "method": {
        "type": "string",
        "enum": [
          "PUT",
          "POST"
        ]
      },
      "headers": {
        "type": "object",
        "additionalProperties": {
          "type": "string"
        }
      },
      "fields": {
        "type": "object",
        "additionalProperties": {
          "type": "string"
        }
      },
      "direct": {
        "type": "boolean"
      },
      "expires_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      }
    }
  },
  "FileAccess": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "url",
      "expires_at"
    ],
    "properties": {
      "url": {
        "type": "string",
        "maxLength": 8192
      },
      "expires_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      }
    }
  },
  "StorageLocationListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/StorageLocationList"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      }
    }
  },
  "StorageLocationResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/StorageLocation"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      }
    }
  },
  "FileListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/FileList"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      },
      "message": {
        "type": "string"
      }
    }
  },
  "FileUploadGrantResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/FileUploadGrant"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      }
    }
  },
  "FileEntryResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/FileEntry"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      },
      "message": {
        "type": "string"
      }
    }
  },
  "FileAccessResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/FileAccess"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      }
    }
  },
  "NoteInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "title",
      "body",
      "status"
    ],
    "properties": {
      "title": {
        "type": "string",
        "minLength": 1,
        "maxLength": 120
      },
      "body": {
        "type": "string",
        "maxLength": 5000
      },
      "status": {
        "type": "string",
        "enum": [
          "open",
          "done"
        ]
      },
      "attachment_ids": {
        "type": "array",
        "maxItems": 5,
        "uniqueItems": true,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        }
      }
    }
  },
  "NoteUpdate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "title",
      "body",
      "status",
      "attachment_ids",
      "version"
    ],
    "properties": {
      "title": {
        "type": "string",
        "minLength": 1,
        "maxLength": 120
      },
      "body": {
        "type": "string",
        "maxLength": 5000
      },
      "status": {
        "type": "string",
        "enum": [
          "open",
          "done"
        ]
      },
      "attachment_ids": {
        "type": "array",
        "maxItems": 5,
        "uniqueItems": true,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        }
      },
      "version": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      }
    }
  },
  "NoteVersion": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "version"
    ],
    "properties": {
      "version": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      }
    }
  },
  "NoteEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "title",
      "body",
      "status",
      "attachment_ids",
      "version",
      "created_at",
      "updated_at",
      "capabilities"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "title": {
        "type": "string",
        "minLength": 1,
        "maxLength": 120
      },
      "body": {
        "type": "string",
        "maxLength": 5000
      },
      "status": {
        "type": "string",
        "enum": [
          "open",
          "done"
        ]
      },
      "attachment_ids": {
        "type": "array",
        "maxItems": 5,
        "uniqueItems": true,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        }
      },
      "version": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      },
      "created_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "updated_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "capabilities": {
        "$ref": "#/components/schemas/NoteCapabilities"
      }
    }
  },
  "NoteQuery": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "search",
      "status",
      "sort",
      "direction",
      "page"
    ],
    "properties": {
      "search": {
        "type": "string",
        "maxLength": 128
      },
      "status": {
        "type": "string",
        "enum": [
          "",
          "open",
          "done"
        ]
      },
      "sort": {
        "type": "string",
        "enum": [
          "updated_at",
          "title"
        ]
      },
      "direction": {
        "type": "string",
        "enum": [
          "asc",
          "desc"
        ]
      },
      "page": {
        "type": "integer",
        "minimum": 1,
        "maximum": 100000
      }
    }
  },
  "NoteList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "page",
      "page_size"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NoteEntry"
        }
      },
      "total": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "page": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      },
      "page_size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 50
      }
    }
  },
  "ManagedNoteEditInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "title",
      "body",
      "version"
    ],
    "properties": {
      "title": {
        "type": "string",
        "minLength": 1,
        "maxLength": 120
      },
      "body": {
        "type": "string",
        "maxLength": 5000
      },
      "version": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      }
    }
  },
  "ManagedNoteDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "title",
      "body",
      "status",
      "version"
    ],
    "properties": {
      "title": {
        "type": "string"
      },
      "body": {
        "type": "string"
      },
      "status": {
        "type": "string",
        "enum": [
          "open",
          "done"
        ]
      },
      "version": {
        "type": "integer"
      }
    }
  },
  "ManagedNoteDetailResponse": {
    "type": "object",
    "required": [
      "code",
      "message",
      "request_id",
      "data"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "request_id": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/ManagedNoteDetail"
      }
    }
  },
  "NoteManagementStatusInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "status",
      "version"
    ],
    "properties": {
      "status": {
        "type": "string",
        "enum": [
          "open",
          "done"
        ]
      },
      "version": {
        "type": "integer",
        "minimum": 1,
        "maximum": 2147483647
      }
    }
  },
  "NoteManagementEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "owner_id",
      "owner_name",
      "owner_username",
      "title",
      "version",
      "can_preview",
      "can_edit",
      "can_update",
      "can_delete",
      "status",
      "updated_at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "owner_id": {
        "type": "string",
        "maxLength": 64
      },
      "owner_name": {
        "type": "string",
        "maxLength": 80
      },
      "owner_username": {
        "type": "string",
        "maxLength": 64
      },
      "title": {
        "type": "string",
        "maxLength": 120
      },
      "version": {
        "type": "integer",
        "minimum": 1,
        "maximum": 2147483647
      },
      "can_preview": {
        "type": "boolean"
      },
      "can_edit": {
        "type": "boolean"
      },
      "can_update": {
        "type": "boolean"
      },
      "can_delete": {
        "type": "boolean"
      },
      "status": {
        "type": "string",
        "enum": [
          "open",
          "done"
        ]
      },
      "updated_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      }
    }
  },
  "NoteManagementList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "page",
      "page_size"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NoteManagementEntry"
        }
      },
      "total": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "page": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      },
      "page_size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 50
      }
    }
  },
  "NoteManagementListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/NoteManagementList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "NoteResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/NoteEntry"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "NoteListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/NoteList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "UpdateRelease": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "version",
      "notes",
      "published_at",
      "prerelease",
      "url",
      "source"
    ],
    "properties": {
      "version": {
        "type": "string"
      },
      "notes": {
        "type": "string"
      },
      "published_at": {
        "type": "string"
      },
      "prerelease": {
        "type": "boolean"
      },
      "url": {
        "type": "string"
      },
      "source": {
        "type": "string"
      }
    }
  },
  "UpdateJob": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "status",
      "message",
      "progress",
      "version",
      "started_at",
      "finished_at"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "progress": {
        "type": "integer",
        "minimum": 0,
        "maximum": 100
      },
      "version": {
        "type": "string"
      },
      "started_at": {
        "type": "string"
      },
      "finished_at": {
        "type": "string"
      }
    }
  },
  "UpdateOverview": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "current_version",
      "latest_version",
      "channel",
      "source",
      "available",
      "verified",
      "can_apply",
      "reason",
      "checked_at",
      "last_error",
      "history",
      "job"
    ],
    "properties": {
      "current_version": {
        "type": "string"
      },
      "latest_version": {
        "type": "string"
      },
      "channel": {
        "type": "string"
      },
      "source": {
        "type": "string"
      },
      "available": {
        "type": "boolean"
      },
      "verified": {
        "type": "boolean"
      },
      "can_apply": {
        "type": "boolean"
      },
      "reason": {
        "type": "string"
      },
      "checked_at": {
        "type": "string"
      },
      "last_error": {
        "type": "string"
      },
      "history": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/UpdateRelease"
        }
      },
      "job": {
        "$ref": "#/components/schemas/UpdateJob"
      }
    }
  },
  "UpdateApplyInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "version",
      "backup_confirmed"
    ],
    "properties": {
      "version": {
        "type": "string",
        "pattern": "^[0-9]+\\.[0-9]+\\.[0-9]+$",
        "maxLength": 40
      },
      "backup_confirmed": {
        "type": "boolean"
      }
    }
  },
  "UpdateOverviewResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/UpdateOverview"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "UpdateJobResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/UpdateJob"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "AuditLogQuery": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "action",
      "search",
      "start",
      "end",
      "sort",
      "direction",
      "page",
      "page_size"
    ],
    "properties": {
      "action": {
        "type": "string",
        "maxLength": 128
      },
      "search": {
        "type": "string",
        "maxLength": 128
      },
      "start": {
        "type": "integer",
        "minimum": 0
      },
      "end": {
        "type": "integer",
        "minimum": 0
      },
      "sort": {
        "type": "string",
        "enum": [
          "created_at",
          "id"
        ]
      },
      "direction": {
        "type": "string",
        "enum": [
          "asc",
          "desc"
        ]
      },
      "page": {
        "type": "integer",
        "minimum": 1,
        "maximum": 100000
      },
      "page_size": {
        "type": "integer",
        "minimum": 20,
        "maximum": 100
      }
    }
  },
  "AuditLogExport": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "filename",
      "content",
      "exported",
      "total",
      "truncated"
    ],
    "properties": {
      "filename": {
        "type": "string"
      },
      "content": {
        "type": "string"
      },
      "exported": {
        "type": "integer"
      },
      "total": {
        "type": "integer"
      },
      "truncated": {
        "type": "boolean"
      }
    }
  },
  "AuditLogExportResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AuditLogExport"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "MailTemplateInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "purpose",
      "subject",
      "body"
    ],
    "properties": {
      "purpose": {
        "type": "string",
        "enum": [
          "test",
          "verify",
          "login",
          "reset",
          "notification"
        ]
      },
      "subject": {
        "type": "string",
        "minLength": 1,
        "maxLength": 160
      },
      "body": {
        "type": "string",
        "minLength": 1,
        "maxLength": 12000
      }
    }
  },
  "MailTemplateTestInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "template",
      "recipient"
    ],
    "properties": {
      "template": {
        "$ref": "#/components/schemas/MailTemplateInput"
      },
      "recipient": {
        "type": "string",
        "format": "email",
        "maxLength": 254
      }
    }
  },
  "MailTemplateVariable": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "key",
      "sample"
    ],
    "properties": {
      "key": {
        "type": "string"
      },
      "sample": {
        "type": "string"
      }
    }
  },
  "MailTemplateResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/MailTemplate"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "MailTemplateReset": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "purpose"
    ],
    "properties": {
      "purpose": {
        "type": "string",
        "enum": [
          "test",
          "verify",
          "login",
          "reset",
          "notification"
        ]
      }
    }
  },
  "AnnouncementInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "content",
      "format",
      "type",
      "note",
      "status",
      "publish_at",
      "title",
      "notify_mode",
      "ends_at",
      "audience",
      "recipient_ids"
    ],
    "properties": {
      "content": {
        "type": "string",
        "maxLength": 10000,
        "minLength": 1
      },
      "format": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "markdown",
          "html"
        ]
      },
      "type": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "info",
          "success",
          "warning",
          "error"
        ]
      },
      "note": {
        "type": "string",
        "maxLength": 100
      },
      "status": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "draft",
          "published",
          "archived"
        ]
      },
      "publish_at": {
        "type": "integer",
        "minimum": 1,
        "maximum": 4102444800
      },
      "title": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "notify_mode": {
        "type": "string",
        "enum": [
          "silent",
          "popup"
        ],
        "maxLength": 16
      },
      "ends_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 4102444800
      },
      "audience": {
        "type": "string",
        "enum": [
          "all",
          "selected"
        ],
        "maxLength": 16
      },
      "recipient_ids": {
        "type": "array",
        "maxItems": 500,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        }
      }
    }
  },
  "AnnouncementUpdate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "content",
      "format",
      "type",
      "note",
      "status",
      "publish_at",
      "version",
      "title",
      "notify_mode",
      "ends_at",
      "audience",
      "recipient_ids"
    ],
    "properties": {
      "content": {
        "type": "string",
        "maxLength": 10000,
        "minLength": 1
      },
      "format": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "markdown",
          "html"
        ]
      },
      "type": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "info",
          "success",
          "warning",
          "error"
        ]
      },
      "note": {
        "type": "string",
        "maxLength": 100
      },
      "status": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "draft",
          "published",
          "archived"
        ]
      },
      "publish_at": {
        "type": "integer",
        "minimum": 1,
        "maximum": 4102444800
      },
      "version": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      },
      "title": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "notify_mode": {
        "type": "string",
        "enum": [
          "silent",
          "popup"
        ],
        "maxLength": 16
      },
      "ends_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 4102444800
      },
      "audience": {
        "type": "string",
        "enum": [
          "all",
          "selected"
        ],
        "maxLength": 16
      },
      "recipient_ids": {
        "type": "array",
        "maxItems": 500,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        }
      }
    }
  },
  "AnnouncementEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "version",
      "created_at",
      "updated_at",
      "content",
      "format",
      "type",
      "note",
      "status",
      "publish_at",
      "content_html",
      "created_by",
      "updated_by",
      "title",
      "notify_mode",
      "ends_at",
      "audience",
      "recipient_ids"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "version": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      },
      "created_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "updated_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "content": {
        "type": "string",
        "maxLength": 10000,
        "minLength": 1
      },
      "format": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "markdown",
          "html"
        ]
      },
      "type": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "info",
          "success",
          "warning",
          "error"
        ]
      },
      "note": {
        "type": "string",
        "maxLength": 100
      },
      "status": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "draft",
          "published",
          "archived"
        ]
      },
      "publish_at": {
        "type": "integer",
        "minimum": 1,
        "maximum": 4102444800
      },
      "content_html": {
        "type": "string",
        "maxLength": 100000
      },
      "created_by": {
        "type": "string",
        "maxLength": 64
      },
      "updated_by": {
        "type": "string",
        "maxLength": 64
      },
      "title": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "notify_mode": {
        "type": "string",
        "enum": [
          "silent",
          "popup"
        ],
        "maxLength": 16
      },
      "ends_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 4102444800
      },
      "audience": {
        "type": "string",
        "enum": [
          "all",
          "selected"
        ],
        "maxLength": 16
      },
      "recipient_ids": {
        "type": "array",
        "maxItems": 500,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        }
      }
    }
  },
  "AnnouncementPublic": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "content",
      "content_html",
      "format",
      "type",
      "publish_at",
      "title",
      "notify_mode",
      "ends_at",
      "read_at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "content": {
        "type": "string",
        "maxLength": 10000,
        "minLength": 1
      },
      "content_html": {
        "type": "string",
        "maxLength": 100000
      },
      "format": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "markdown",
          "html"
        ]
      },
      "type": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "info",
          "success",
          "warning",
          "error"
        ]
      },
      "publish_at": {
        "type": "integer",
        "minimum": 1,
        "maximum": 4102444800
      },
      "title": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "notify_mode": {
        "type": "string",
        "enum": [
          "silent",
          "popup"
        ],
        "maxLength": 16
      },
      "ends_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 4102444800
      },
      "read_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 4102444800
      }
    }
  },
  "AnnouncementQuery": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "search",
      "status",
      "page",
      "page_size"
    ],
    "properties": {
      "search": {
        "type": "string",
        "maxLength": 128
      },
      "status": {
        "type": "string",
        "maxLength": 64,
        "enum": [
          "",
          "draft",
          "published",
          "scheduled",
          "archived",
          "expired"
        ]
      },
      "page": {
        "type": "integer",
        "minimum": 1,
        "maximum": 100000
      },
      "page_size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 50
      }
    }
  },
  "AnnouncementList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "page",
      "page_size",
      "enabled"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/AnnouncementEntry"
        }
      },
      "total": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "page": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      },
      "page_size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 50
      },
      "enabled": {
        "type": "boolean"
      }
    }
  },
  "AnnouncementFeed": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "page",
      "page_size",
      "enabled",
      "unread_count"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/AnnouncementPublic"
        }
      },
      "total": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "page": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      },
      "page_size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 50
      },
      "enabled": {
        "type": "boolean"
      },
      "unread_count": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      }
    }
  },
  "AnnouncementSelection": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "version"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64,
        "minLength": 1
      },
      "version": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      }
    }
  },
  "AnnouncementDelete": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "minItems": 1,
        "maxItems": 50,
        "items": {
          "$ref": "#/components/schemas/AnnouncementSelection"
        }
      }
    }
  },
  "AnnouncementSetting": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "enabled"
    ],
    "properties": {
      "enabled": {
        "type": "boolean"
      }
    }
  },
  "AnnouncementPreview": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "content_html"
    ],
    "properties": {
      "content_html": {
        "type": "string",
        "maxLength": 100000
      }
    }
  },
  "AnnouncementEntryResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AnnouncementEntry"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "AnnouncementListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AnnouncementList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "AnnouncementFeedResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AnnouncementFeed"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "AnnouncementPublicResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AnnouncementPublic"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "AnnouncementSettingResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AnnouncementSetting"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "AnnouncementPreviewResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AnnouncementPreview"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "MultipartUploadInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "original_name",
      "mime_type",
      "size",
      "fingerprint"
    ],
    "properties": {
      "original_name": {
        "type": "string",
        "maxLength": 255,
        "minLength": 1
      },
      "mime_type": {
        "type": "string",
        "maxLength": 255,
        "minLength": 1
      },
      "size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 68719476736
      },
      "fingerprint": {
        "type": "string",
        "pattern": "^[a-f0-9]{64}$",
        "minLength": 64,
        "maxLength": 64
      },
      "upload_path": {
        "type": "string",
        "maxLength": 200
      }
    }
  },
  "UploadPolicy": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "max_size",
      "part_size",
      "parallelism",
      "resume_hours",
      "upload_paths",
      "allowed_extensions"
    ],
    "properties": {
      "max_size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 68719476736
      },
      "part_size": {
        "type": "integer",
        "minimum": 5242880,
        "maximum": 67108864
      },
      "parallelism": {
        "type": "integer",
        "minimum": 1,
        "maximum": 6
      },
      "resume_hours": {
        "type": "integer",
        "minimum": 1,
        "maximum": 168
      },
      "upload_paths": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "allowed_extensions": {
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    }
  },
  "UploadPart": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "number",
      "size"
    ],
    "properties": {
      "number": {
        "type": "integer",
        "minimum": 1,
        "maximum": 10000
      },
      "size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 67108864
      }
    }
  },
  "MultipartUpload": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "file",
      "fingerprint",
      "part_size",
      "part_count",
      "expires_at",
      "parts"
    ],
    "properties": {
      "file": {
        "$ref": "#/components/schemas/FileEntry"
      },
      "fingerprint": {
        "type": "string",
        "maxLength": 64,
        "minLength": 1
      },
      "part_size": {
        "type": "integer",
        "minimum": 5242880,
        "maximum": 67108864
      },
      "part_count": {
        "type": "integer",
        "minimum": 1,
        "maximum": 10000
      },
      "expires_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "parts": {
        "type": "array",
        "maxItems": 10000,
        "items": {
          "$ref": "#/components/schemas/UploadPart"
        }
      }
    }
  },
  "UploadPartInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "number"
    ],
    "properties": {
      "number": {
        "type": "integer",
        "minimum": 1,
        "maximum": 10000
      }
    }
  },
  "UploadPolicyResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/UploadPolicy"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      },
      "message": {
        "type": "string"
      }
    }
  },
  "MultipartUploadResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/MultipartUpload"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      },
      "message": {
        "type": "string"
      }
    }
  },
  "AccountProfile": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "user",
      "display_name",
      "totp_enabled",
      "force_2fa",
      "can_disable_2fa"
    ],
    "properties": {
      "user": {
        "$ref": "#/components/schemas/User"
      },
      "display_name": {
        "type": "string",
        "maxLength": 80,
        "minLength": 0
      },
      "totp_enabled": {
        "type": "boolean"
      },
      "force_2fa": {
        "type": "boolean"
      },
      "can_disable_2fa": {
        "type": "boolean"
      },
      "avatar_url": {
        "type": "string",
        "maxLength": 2000
      }
    }
  },
  "ProfileInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "display_name"
    ],
    "properties": {
      "display_name": {
        "type": "string",
        "maxLength": 80,
        "minLength": 0
      },
      "avatar_file_id": {
        "type": "string",
        "maxLength": 80
      }
    }
  },
  "TOTPSetupInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "password"
    ],
    "properties": {
      "password": {
        "type": "string",
        "maxLength": 128,
        "minLength": 1
      }
    }
  },
  "TOTPSetup": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "secret",
      "otpauth_url",
      "expires_at"
    ],
    "properties": {
      "secret": {
        "type": "string",
        "maxLength": 128,
        "minLength": 0
      },
      "otpauth_url": {
        "type": "string",
        "maxLength": 2048,
        "minLength": 0
      },
      "expires_at": {
        "type": "integer"
      }
    }
  },
  "SecurityCodeInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64,
        "minLength": 6
      }
    }
  },
  "RecoveryCodes": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "codes"
    ],
    "properties": {
      "codes": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 128,
          "minLength": 0
        }
      }
    }
  },
  "LoginDevice": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "ip_address",
      "user_agent",
      "created_at",
      "last_seen_at",
      "expires_at",
      "current"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 128,
        "minLength": 0
      },
      "ip_address": {
        "type": "string",
        "maxLength": 128,
        "minLength": 0
      },
      "user_agent": {
        "type": "string",
        "maxLength": 512,
        "minLength": 0
      },
      "created_at": {
        "type": "integer"
      },
      "last_seen_at": {
        "type": "integer"
      },
      "expires_at": {
        "type": "integer"
      },
      "current": {
        "type": "boolean"
      }
    }
  },
  "LoginDevices": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/LoginDevice"
        }
      }
    }
  },
  "RevokeDeviceInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64,
        "minLength": 1
      }
    }
  },
  "EmailChangeInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "current_challenge_id",
      "email"
    ],
    "properties": {
      "current_challenge_id": {
        "type": "string",
        "maxLength": 64,
        "minLength": 0
      },
      "email": {
        "type": "string",
        "format": "email",
        "maxLength": 254
      }
    }
  },
  "EmailChangeVerifyInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "challenge_id",
      "code"
    ],
    "properties": {
      "challenge_id": {
        "type": "string",
        "maxLength": 64,
        "minLength": 1
      },
      "code": {
        "type": "string",
        "pattern": "^[0-9]{6}$",
        "minLength": 6,
        "maxLength": 6
      }
    }
  },
  "AccountProfileResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AccountProfile"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "TOTPSetupResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/TOTPSetup"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "RecoveryCodesResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/RecoveryCodes"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "LoginDevicesResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/LoginDevices"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "AnnouncementReader": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "username",
      "email",
      "eligible",
      "read_at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "username": {
        "type": "string",
        "maxLength": 64
      },
      "email": {
        "type": "string",
        "maxLength": 254
      },
      "eligible": {
        "type": "boolean"
      },
      "read_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 4102444800
      }
    }
  },
  "AnnouncementReadStatus": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "page",
      "page_size"
    ],
    "properties": {
      "read_count": {
        "type": "integer",
        "minimum": 0
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/AnnouncementReader"
        }
      },
      "total": {
        "type": "integer"
      },
      "page": {
        "type": "integer"
      },
      "page_size": {
        "type": "integer"
      }
    }
  },
  "AnnouncementReadStatusResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/AnnouncementReadStatus"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "NotifyRule": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "event",
      "user_email",
      "admin_email",
      "admin_channel"
    ],
    "properties": {
      "event": {
        "type": "string",
        "maxLength": 40
      },
      "user_email": {
        "type": "boolean"
      },
      "admin_email": {
        "type": "boolean"
      },
      "admin_channel": {
        "type": "boolean"
      }
    }
  },
  "NotifyTemplate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "event",
      "title",
      "body"
    ],
    "properties": {
      "event": {
        "type": "string",
        "maxLength": 40
      },
      "title": {
        "type": "string",
        "maxLength": 160
      },
      "body": {
        "type": "string",
        "maxLength": 4000
      }
    }
  },
  "NotifyConfiguration": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "enabled",
      "channel_enabled",
      "provider",
      "wecom_key",
      "webhook_url",
      "signing_secret",
      "clear_wecom_key",
      "clear_webhook_url",
      "clear_signing_secret",
      "wecom_configured",
      "webhook_configured",
      "signing_configured",
      "rules",
      "templates"
    ],
    "properties": {
      "enabled": {
        "type": "boolean"
      },
      "channel_enabled": {
        "type": "boolean"
      },
      "provider": {
        "type": "string",
        "enum": [
          "wecom",
          "webhook"
        ]
      },
      "wecom_key": {
        "type": "string",
        "maxLength": 512
      },
      "webhook_url": {
        "type": "string",
        "maxLength": 2048
      },
      "signing_secret": {
        "type": "string",
        "maxLength": 512
      },
      "clear_wecom_key": {
        "type": "boolean"
      },
      "clear_webhook_url": {
        "type": "boolean"
      },
      "clear_signing_secret": {
        "type": "boolean"
      },
      "wecom_configured": {
        "type": "boolean"
      },
      "webhook_configured": {
        "type": "boolean"
      },
      "signing_configured": {
        "type": "boolean"
      },
      "rules": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NotifyRule"
        },
        "maxItems": 32
      },
      "templates": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NotifyTemplate"
        },
        "maxItems": 32
      },
      "section": {
        "type": "string",
        "enum": [
          "channels",
          "templates",
          "system"
        ]
      },
      "catalog": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NotifyEvent"
        },
        "maxItems": 32
      },
      "mail_ready": {
        "type": "boolean"
      },
      "admin_email_ready": {
        "type": "boolean"
      }
    }
  },
  "NotifyPreview": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "title",
      "body"
    ],
    "properties": {
      "email_subject": {
        "type": "string"
      },
      "email_html": {
        "type": "string"
      },
      "title": {
        "type": "string",
        "maxLength": 512
      },
      "body": {
        "type": "string",
        "maxLength": 12000
      }
    }
  },
  "NotifyTest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "template",
      "destination",
      "recipient"
    ],
    "properties": {
      "template": {
        "$ref": "#/components/schemas/NotifyTemplate"
      },
      "destination": {
        "type": "string",
        "enum": [
          "channel",
          "email"
        ]
      },
      "recipient": {
        "type": "string",
        "maxLength": 254
      }
    }
  },
  "NotifyConfigurationResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/NotifyConfiguration"
      }
    }
  },
  "NotifyPreviewResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/NotifyPreview"
      }
    }
  },
  "RoleSaveInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "permissions"
    ],
    "properties": {
      "name": {
        "type": "string",
        "maxLength": 80
      },
      "code": {
        "type": "string",
        "maxLength": 64,
        "pattern": "^\\s*([A-Za-z0-9][A-Za-z0-9_-]*)?\\s*$"
      },
      "description": {
        "type": "string",
        "maxLength": 500
      },
      "sort": {
        "type": "integer",
        "minimum": 0,
        "maximum": 2147483647
      },
      "enabled": {
        "type": "boolean"
      },
      "permissions": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "maxItems": 64
      },
      "realm": {
        "type": "string",
        "enum": [
          "user",
          "administrator"
        ]
      },
      "version": {
        "type": "integer",
        "minimum": 1
      },
      "data_scope": {
        "type": "string",
        "enum": [
          "all",
          "dept",
          "dept_and_below",
          "custom",
          "self"
        ]
      },
      "department_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 100
      },
      "menu_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "action_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "operation_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      }
    }
  },
  "MenuList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "version",
      "sections",
      "nodes",
      "pages"
    ],
    "properties": {
      "version": {
        "type": "integer",
        "minimum": 0
      },
      "sections": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NavigationSection"
        }
      },
      "nodes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NavigationNode"
        }
      },
      "pages": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NavigationPage"
        }
      }
    }
  },
  "MenuSaveInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "version",
      "sections",
      "nodes"
    ],
    "properties": {
      "version": {
        "type": "integer",
        "minimum": 0
      },
      "sections": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NavigationSection"
        }
      },
      "nodes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NavigationNode"
        }
      },
      "role_assignments": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NavigationRoleAssignment"
        },
        "maxItems": 256
      },
      "reset": {
        "type": "boolean"
      }
    }
  },
  "MenuListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/MenuList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "DictionarySummary": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "code",
      "name",
      "description",
      "item_count",
      "created_at",
      "updated_at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "name": {
        "type": "string",
        "maxLength": 80
      },
      "description": {
        "type": "string",
        "maxLength": 200
      },
      "item_count": {
        "type": "integer"
      },
      "created_at": {
        "type": "integer"
      },
      "updated_at": {
        "type": "integer"
      }
    }
  },
  "DictionaryList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictionarySummary"
        }
      }
    }
  },
  "DictionaryItemEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "value",
      "label",
      "remark",
      "sort",
      "status"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "value": {
        "type": "string",
        "maxLength": 128,
        "minLength": 1
      },
      "label": {
        "type": "string",
        "maxLength": 80,
        "minLength": 1
      },
      "remark": {
        "type": "string",
        "maxLength": 200
      },
      "sort": {
        "type": "integer",
        "minimum": 0,
        "maximum": 2147483647
      },
      "status": {
        "type": "string",
        "maxLength": 16,
        "enum": [
          "active",
          "disabled"
        ]
      }
    }
  },
  "DictionaryDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "code",
      "name",
      "description",
      "items",
      "revision"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "name": {
        "type": "string",
        "maxLength": 80
      },
      "description": {
        "type": "string",
        "maxLength": 200
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictionaryItemEntry"
        }
      },
      "revision": {
        "type": "string",
        "minLength": 64,
        "maxLength": 64
      }
    }
  },
  "DictionaryCreateInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "name",
      "description"
    ],
    "properties": {
      "code": {
        "type": "string",
        "minLength": 2,
        "maxLength": 64,
        "pattern": "^[a-z][a-z0-9_]*$"
      },
      "name": {
        "type": "string",
        "maxLength": 80,
        "minLength": 1
      },
      "description": {
        "type": "string",
        "maxLength": 200
      }
    }
  },
  "DictionaryUpdateInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "description"
    ],
    "properties": {
      "name": {
        "type": "string",
        "maxLength": 80,
        "minLength": 1
      },
      "description": {
        "type": "string",
        "maxLength": 200
      }
    }
  },
  "DictionaryItemsInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictionaryItemEntry"
        },
        "maxItems": 512
      },
      "expected_revision": {
        "type": "string",
        "minLength": 64,
        "maxLength": 64,
        "pattern": "^[a-f0-9]{64}$"
      }
    }
  },
  "Department": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "code",
      "name",
      "sort",
      "enabled",
      "description",
      "leader_name",
      "member_count",
      "created_at",
      "updated_at",
      "version"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "code": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "pattern": "^[A-Z0-9][A-Z0-9_-]*$"
      },
      "name": {
        "type": "string",
        "maxLength": 64
      },
      "parent_id": {
        "type": "string",
        "maxLength": 64
      },
      "sort": {
        "type": "integer"
      },
      "enabled": {
        "type": "boolean"
      },
      "description": {
        "type": "string",
        "maxLength": 500
      },
      "leader_name": {
        "type": "string",
        "maxLength": 80
      },
      "member_count": {
        "type": "integer"
      },
      "created_at": {
        "type": "integer"
      },
      "updated_at": {
        "type": "integer"
      },
      "version": {
        "type": "integer",
        "minimum": 1
      },
      "leader_user_id": {
        "type": "string",
        "maxLength": 64
      },
      "leader": {
        "$ref": "#/components/schemas/DepartmentLeader"
      }
    }
  },
  "DepartmentList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Department"
        }
      },
      "total": {
        "type": "integer"
      }
    }
  },
  "DepartmentSaveInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name"
    ],
    "properties": {
      "code": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "pattern": "^[A-Za-z0-9][A-Za-z0-9_-]*$"
      },
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      },
      "parent_id": {
        "type": "string",
        "maxLength": 64
      },
      "sort": {
        "type": "integer",
        "minimum": 0,
        "maximum": 2147483647
      },
      "enabled": {
        "type": "boolean"
      },
      "description": {
        "type": "string",
        "maxLength": 500
      },
      "leader_name": {
        "type": "string",
        "maxLength": 64
      },
      "version": {
        "type": "integer",
        "minimum": 1
      },
      "leader_user_id": {
        "type": "string",
        "maxLength": 64
      }
    }
  },
  "DepartmentResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/Department"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "DepartmentListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/DepartmentList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "DictionaryListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/DictionaryList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "DictionaryDetailResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/DictionaryDetail"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "DictionarySummaryResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/DictionarySummary"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "TaskEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "schedule",
      "enabled",
      "last_run_at",
      "last_status",
      "last_error",
      "run_count",
      "next_run_at",
      "description",
      "executor",
      "custom"
    ],
    "properties": {
      "name": {
        "type": "string",
        "maxLength": 64
      },
      "schedule": {
        "type": "string",
        "maxLength": 64
      },
      "description": {
        "type": "string",
        "maxLength": 200
      },
      "executor": {
        "type": "string",
        "maxLength": 64
      },
      "custom": {
        "type": "boolean"
      },
      "enabled": {
        "type": "boolean"
      },
      "last_run_at": {
        "type": "integer"
      },
      "last_status": {
        "type": "string",
        "maxLength": 16
      },
      "last_error": {
        "type": "string",
        "maxLength": 200
      },
      "run_count": {
        "type": "integer"
      },
      "next_run_at": {
        "type": "integer"
      }
    }
  },
  "TaskList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "executors"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/TaskEntry"
        }
      },
      "executors": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/TaskExecutor"
        }
      }
    }
  },
  "TaskUpdateInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "enabled"
    ],
    "properties": {
      "enabled": {
        "type": "boolean"
      }
    }
  },
  "TaskExecutor": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "key",
      "description"
    ],
    "properties": {
      "key": {
        "type": "string",
        "maxLength": 64
      },
      "description": {
        "type": "string",
        "maxLength": 200
      }
    }
  },
  "TaskCreateInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "description",
      "schedule",
      "executor"
    ],
    "properties": {
      "name": {
        "type": "string",
        "maxLength": 64,
        "pattern": "^[a-z][a-z0-9._-]{1,63}$"
      },
      "description": {
        "type": "string",
        "maxLength": 200
      },
      "schedule": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      },
      "executor": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      }
    }
  },
  "TaskEditInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "description",
      "schedule",
      "executor"
    ],
    "properties": {
      "description": {
        "type": "string",
        "maxLength": 200
      },
      "schedule": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      },
      "executor": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      }
    }
  },
  "TaskRunEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "started_at",
      "duration_ms",
      "status",
      "error"
    ],
    "properties": {
      "started_at": {
        "type": "integer"
      },
      "duration_ms": {
        "type": "integer"
      },
      "status": {
        "type": "string",
        "maxLength": 16
      },
      "error": {
        "type": "string",
        "maxLength": 200
      }
    }
  },
  "TaskRunList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/TaskRunEntry"
        }
      }
    }
  },
  "TaskRunListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/TaskRunList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "TaskListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/TaskList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "TaskEntryResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/TaskEntry"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "TaskTrigger": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "triggered"
    ],
    "properties": {
      "triggered": {
        "type": "boolean"
      }
    }
  },
  "TaskTriggerResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/TaskTrigger"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "InboxEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "type",
      "source_id",
      "title",
      "body",
      "created_at",
      "read_at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "type": {
        "type": "string",
        "maxLength": 32
      },
      "source_id": {
        "type": "string",
        "maxLength": 64
      },
      "title": {
        "type": "string",
        "maxLength": 200
      },
      "actions": {
        "type": "array",
        "maxItems": 4,
        "items": {
          "$ref": "#/components/schemas/InboxAction"
        }
      },
      "created_at": {
        "type": "integer"
      },
      "read_at": {
        "type": "integer"
      },
      "body": {
        "type": "string",
        "maxLength": 2000
      }
    }
  },
  "InboxList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "unread",
      "total",
      "page",
      "page_size"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/InboxEntry"
        }
      },
      "unread": {
        "type": "integer"
      },
      "total": {
        "type": "integer",
        "minimum": 0
      },
      "page": {
        "type": "integer",
        "minimum": 1
      },
      "page_size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 50
      }
    }
  },
  "InboxListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/InboxList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "UserImportResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "created",
      "failed"
    ],
    "properties": {
      "created": {
        "type": "integer"
      },
      "failed": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/UserImportFailure"
        }
      }
    }
  },
  "UserImportResultResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/UserImportResult"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "ActivityDay": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "date",
      "count"
    ],
    "properties": {
      "date": {
        "type": "string",
        "maxLength": 10
      },
      "count": {
        "type": "integer"
      }
    }
  },
  "UserImportFailure": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "row",
      "error"
    ],
    "properties": {
      "row": {
        "type": "integer"
      },
      "error": {
        "type": "string",
        "maxLength": 200
      }
    }
  },
  "NavigationSection": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "surfaces",
      "name",
      "sort",
      "visible",
      "show_title"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "name": {
        "type": "string",
        "maxLength": 80
      },
      "sort": {
        "type": "integer",
        "minimum": 0
      },
      "visible": {
        "type": "boolean"
      },
      "show_title": {
        "type": "boolean"
      },
      "surfaces": {
        "type": "array",
        "items": {
          "type": "string",
          "enum": [
            "user",
            "administrator"
          ]
        },
        "minItems": 1,
        "uniqueItems": true
      }
    }
  },
  "NavigationNode": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "section_id",
      "type",
      "label",
      "icon",
      "sort",
      "visible",
      "open_mode",
      "badge_text",
      "badge_color",
      "badge_dot",
      "operation_ids",
      "disabled",
      "surfaces"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "section_id": {
        "type": "string",
        "maxLength": 64
      },
      "parent_id": {
        "type": "string",
        "maxLength": 64
      },
      "type": {
        "type": "string",
        "enum": [
          "directory",
          "page",
          "link",
          "action"
        ]
      },
      "route_id": {
        "type": "string",
        "maxLength": 64
      },
      "label": {
        "type": "string",
        "maxLength": 80
      },
      "icon": {
        "type": "string",
        "maxLength": 64
      },
      "sort": {
        "type": "integer",
        "minimum": 0
      },
      "visible": {
        "type": "boolean"
      },
      "url": {
        "type": "string",
        "maxLength": 2048
      },
      "open_mode": {
        "type": "string",
        "enum": [
          "same_tab",
          "new_tab"
        ]
      },
      "badge_text": {
        "type": "string",
        "maxLength": 40
      },
      "badge_color": {
        "type": "string",
        "maxLength": 32
      },
      "badge_dot": {
        "type": "boolean"
      },
      "active_menu": {
        "type": "string",
        "maxLength": 64
      },
      "permission": {
        "type": "string",
        "maxLength": 64
      },
      "operation_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "disabled": {
        "type": "boolean"
      },
      "surfaces": {
        "type": "array",
        "items": {
          "type": "string",
          "enum": [
            "user",
            "administrator"
          ]
        },
        "minItems": 1,
        "uniqueItems": true
      }
    }
  },
  "NavigationPage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "surfaces",
      "permission",
      "group"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "surfaces": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "permission": {
        "type": "string",
        "maxLength": 64
      },
      "group": {
        "type": "string",
        "maxLength": 64
      }
    }
  },
  "Navigation": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "version",
      "sections",
      "nodes"
    ],
    "properties": {
      "version": {
        "type": "integer",
        "minimum": 0
      },
      "sections": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NavigationSection"
        }
      },
      "nodes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NavigationNode"
        }
      }
    }
  },
  "NavigationRoleAssignment": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "role_id",
      "menu_ids",
      "action_ids"
    ],
    "properties": {
      "role_id": {
        "type": "string",
        "maxLength": 64
      },
      "menu_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "action_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      }
    }
  },
  "APIOperation": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "operation_id",
      "method",
      "path",
      "summary",
      "tags",
      "realm",
      "permissions",
      "permission_mode",
      "csrf",
      "super_admin",
      "grantable"
    ],
    "properties": {
      "operation_id": {
        "type": "string",
        "maxLength": 128
      },
      "method": {
        "type": "string",
        "maxLength": 16
      },
      "path": {
        "type": "string",
        "maxLength": 256
      },
      "summary": {
        "type": "string",
        "maxLength": 500
      },
      "tags": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "realm": {
        "type": "string"
      },
      "permissions": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "permission_mode": {
        "type": "string"
      },
      "csrf": {
        "type": "boolean"
      },
      "super_admin": {
        "type": "boolean"
      },
      "grantable": {
        "type": "boolean"
      }
    }
  },
  "APIOperationList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/APIOperation"
        }
      }
    }
  },
  "APIOperationListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/APIOperationList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "Post": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "code",
      "name",
      "sort",
      "enabled",
      "description",
      "created_at",
      "updated_at",
      "member_count",
      "version"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "name": {
        "type": "string",
        "maxLength": 64
      },
      "sort": {
        "type": "integer"
      },
      "enabled": {
        "type": "boolean"
      },
      "description": {
        "type": "string",
        "maxLength": 500
      },
      "created_at": {
        "type": "integer"
      },
      "updated_at": {
        "type": "integer"
      },
      "member_count": {
        "type": "integer"
      },
      "version": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "PostList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Post"
        }
      },
      "total": {
        "type": "integer"
      }
    }
  },
  "PostSaveInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "name"
    ],
    "properties": {
      "code": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "pattern": "^\\s*[A-Za-z0-9][A-Za-z0-9_.-]*\\s*$"
      },
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      },
      "sort": {
        "type": "integer",
        "minimum": 0,
        "maximum": 2147483647
      },
      "enabled": {
        "type": "boolean"
      },
      "description": {
        "type": "string",
        "maxLength": 500
      },
      "version": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "PostResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/Post"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "PostListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/PostList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "NoteCapabilities": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "update",
      "delete"
    ],
    "properties": {
      "update": {
        "type": "boolean"
      },
      "delete": {
        "type": "boolean"
      }
    }
  },
  "FileCapabilities": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "download",
      "delete"
    ],
    "properties": {
      "download": {
        "type": "boolean"
      },
      "delete": {
        "type": "boolean"
      }
    }
  },
  "LogTailEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "seq",
      "line"
    ],
    "properties": {
      "seq": {
        "type": "integer"
      },
      "line": {
        "type": "string"
      }
    }
  },
  "LogTailList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "latest_seq",
      "older_count"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/LogTailEntry"
        }
      },
      "latest_seq": {
        "type": "integer"
      },
      "older_count": {
        "type": "integer"
      }
    }
  },
  "LogTailResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/LogTailList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "MonitorHttpService": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "applicable"
    ],
    "properties": {
      "applicable": {
        "type": "boolean"
      },
      "active_requests": {
        "type": "integer"
      },
      "requests_total": {
        "type": "integer"
      },
      "errors_total": {
        "type": "integer"
      },
      "avg_duration_ms": {
        "type": "integer"
      },
      "p95_duration_ms": {
        "type": "integer"
      },
      "request_hours": {
        "type": "array",
        "maxItems": 48,
        "items": {
          "$ref": "#/components/schemas/MonitorRequestHour"
        }
      }
    }
  },
  "MonitorRequestHour": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "hour",
      "count"
    ],
    "properties": {
      "hour": {
        "type": "integer"
      },
      "count": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "MonitorDatabase": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "status",
      "latency_ms"
    ],
    "properties": {
      "status": {
        "type": "string",
        "enum": [
          "healthy",
          "unavailable"
        ]
      },
      "latency_ms": {
        "type": "integer"
      },
      "open_connections": {
        "type": "integer"
      },
      "in_use_connections": {
        "type": "integer"
      },
      "idle_connections": {
        "type": "integer"
      },
      "wait_total": {
        "type": "integer"
      },
      "max_open_connections": {
        "type": "integer"
      },
      "wait_duration_ms": {
        "type": "integer"
      }
    }
  },
  "MonitorStorageService": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "applicable"
    ],
    "properties": {
      "applicable": {
        "type": "boolean"
      },
      "active_location": {
        "type": "string"
      },
      "provider": {
        "type": "string"
      },
      "locations": {
        "type": "integer"
      },
      "probe": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MonitorStorageLocation"
        }
      }
    }
  },
  "MonitorTaskHealth": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "enabled"
    ],
    "properties": {
      "name": {
        "type": "string"
      },
      "enabled": {
        "type": "boolean"
      },
      "last_status": {
        "type": "string"
      },
      "last_error": {
        "type": "string"
      },
      "last_run_at": {
        "type": "integer"
      },
      "next_run_at": {
        "type": "integer"
      },
      "runs": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MonitorTaskRun"
        }
      }
    }
  },
  "MonitorTasksSummary": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "applicable"
    ],
    "properties": {
      "applicable": {
        "type": "boolean"
      },
      "total": {
        "type": "integer"
      },
      "enabled": {
        "type": "integer"
      },
      "failing": {
        "type": "integer"
      },
      "recent": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MonitorTaskHealth"
        }
      }
    }
  },
  "MonitorSnapshot": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "profile",
      "version",
      "commit",
      "build_time",
      "go_version",
      "started_at",
      "uptime_seconds",
      "status",
      "http_service",
      "database",
      "storage",
      "tasks",
      "runtime",
      "host"
    ],
    "properties": {
      "profile": {
        "type": "string"
      },
      "version": {
        "type": "string"
      },
      "commit": {
        "type": "string"
      },
      "build_time": {
        "type": "string"
      },
      "go_version": {
        "type": "string"
      },
      "started_at": {
        "type": "integer"
      },
      "uptime_seconds": {
        "type": "integer"
      },
      "status": {
        "type": "string",
        "enum": [
          "healthy",
          "degraded",
          "unavailable"
        ]
      },
      "http_service": {
        "$ref": "#/components/schemas/MonitorHttpService"
      },
      "database": {
        "$ref": "#/components/schemas/MonitorDatabase"
      },
      "storage": {
        "$ref": "#/components/schemas/MonitorStorageService"
      },
      "tasks": {
        "$ref": "#/components/schemas/MonitorTasksSummary"
      },
      "runtime": {
        "$ref": "#/components/schemas/MonitorRuntimeStats"
      },
      "host": {
        "$ref": "#/components/schemas/MonitorHostStats"
      }
    }
  },
  "MonitorSnapshotResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/MonitorSnapshot"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "MonitorRuntimeStats": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "goroutines",
      "heap_alloc_bytes",
      "heap_sys_bytes",
      "gc_cycles"
    ],
    "properties": {
      "goroutines": {
        "type": "integer"
      },
      "heap_alloc_bytes": {
        "type": "integer"
      },
      "heap_sys_bytes": {
        "type": "integer"
      },
      "gc_cycles": {
        "type": "integer"
      },
      "pause_total_ms": {
        "type": "integer"
      },
      "rss_bytes": {
        "type": "integer"
      },
      "cpu_time_ms": {
        "type": "integer"
      }
    }
  },
  "MonitorHostStats": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "available"
    ],
    "properties": {
      "available": {
        "type": "boolean"
      },
      "hostname": {
        "type": "string"
      },
      "os": {
        "type": "string"
      },
      "platform": {
        "type": "string"
      },
      "platform_version": {
        "type": "string"
      },
      "kernel_version": {
        "type": "string"
      },
      "kernel_arch": {
        "type": "string"
      },
      "host_uptime_seconds": {
        "type": "integer"
      },
      "cpu_model": {
        "type": "string"
      },
      "cpu_cores_logical": {
        "type": "integer"
      },
      "cpu_cores_physical": {
        "type": "integer"
      },
      "cpu_percent": {
        "type": "number"
      },
      "cpu_per_core": {
        "type": "array",
        "items": {
          "type": "number"
        }
      },
      "load_1": {
        "type": "number"
      },
      "load_5": {
        "type": "number"
      },
      "load_15": {
        "type": "number"
      },
      "mem_total_bytes": {
        "type": "integer"
      },
      "mem_used_bytes": {
        "type": "integer"
      },
      "mem_available_bytes": {
        "type": "integer"
      },
      "mem_used_percent": {
        "type": "number"
      },
      "swap_total_bytes": {
        "type": "integer"
      },
      "swap_used_bytes": {
        "type": "integer"
      },
      "net_sent_bytes": {
        "type": "integer"
      },
      "net_recv_bytes": {
        "type": "integer"
      },
      "sampled_at": {
        "type": "integer"
      },
      "disks": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MonitorDiskUsage"
        }
      },
      "net_sent_per_sec": {
        "type": "number"
      },
      "net_recv_per_sec": {
        "type": "number"
      },
      "disk_io": {
        "$ref": "#/components/schemas/MonitorDiskIO"
      },
      "container": {
        "$ref": "#/components/schemas/MonitorContainerView"
      },
      "sensors": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MonitorSensor"
        }
      }
    }
  },
  "MonitorDiskIO": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "read_bytes",
      "written_bytes"
    ],
    "properties": {
      "read_bytes": {
        "type": "integer"
      },
      "written_bytes": {
        "type": "integer"
      },
      "read_per_sec": {
        "type": "number"
      },
      "write_per_sec": {
        "type": "number"
      }
    }
  },
  "MonitorDiskUsage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "path",
      "total_bytes",
      "used_bytes",
      "free_bytes",
      "used_percent"
    ],
    "properties": {
      "path": {
        "type": "string"
      },
      "is_data_dir": {
        "type": "boolean"
      },
      "total_bytes": {
        "type": "integer"
      },
      "used_bytes": {
        "type": "integer"
      },
      "free_bytes": {
        "type": "integer"
      },
      "used_percent": {
        "type": "number"
      }
    }
  },
  "MonitorEvent": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "type",
      "severity",
      "message",
      "at"
    ],
    "properties": {
      "id": {
        "type": "integer"
      },
      "type": {
        "type": "string"
      },
      "severity": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "detail": {
        "type": "string"
      },
      "at": {
        "type": "integer"
      }
    }
  },
  "MonitorEventList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MonitorEvent"
        }
      },
      "total": {
        "type": "integer"
      },
      "capacity": {
        "type": "integer"
      }
    }
  },
  "MonitorEventListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/MonitorEventList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "MonitorTaskRun": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "started_at",
      "duration_ms",
      "status"
    ],
    "properties": {
      "started_at": {
        "type": "integer"
      },
      "duration_ms": {
        "type": "integer"
      },
      "status": {
        "type": "string"
      },
      "error": {
        "type": "string"
      }
    }
  },
  "MonitorStorageLocation": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "provider",
      "active",
      "configured",
      "status"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "provider": {
        "type": "string"
      },
      "active": {
        "type": "boolean"
      },
      "configured": {
        "type": "boolean"
      },
      "status": {
        "type": "string"
      },
      "latency_ms": {
        "type": "integer"
      },
      "checked_at": {
        "type": "integer"
      },
      "error": {
        "type": "string"
      }
    }
  },
  "MonitorContainerView": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "detected"
    ],
    "properties": {
      "detected": {
        "type": "boolean"
      },
      "memory_limit_bytes": {
        "type": "integer"
      },
      "memory_usage_bytes": {
        "type": "integer"
      },
      "cpu_quota_cores": {
        "type": "number"
      },
      "cpu_percent": {
        "type": "number"
      }
    }
  },
  "MonitorSensor": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "label",
      "celsius"
    ],
    "properties": {
      "label": {
        "type": "string"
      },
      "celsius": {
        "type": "number"
      }
    }
  },
  "MonitorStorageLocationResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/MonitorStorageLocation"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "MonitorAlertRule": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "enabled"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "enabled": {
        "type": "boolean"
      },
      "trigger_value": {
        "type": "number"
      },
      "recover_value": {
        "type": "number"
      },
      "consecutive": {
        "type": "integer"
      },
      "cooldown_minutes": {
        "type": "integer"
      }
    }
  },
  "MonitorAlertRules": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "version",
      "rules"
    ],
    "properties": {
      "version": {
        "type": "integer"
      },
      "rules": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MonitorAlertRule"
        }
      }
    }
  },
  "MonitorAlertRulesResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/MonitorAlertRules"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "NotifyVariable": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "key",
      "label",
      "label_en"
    ],
    "properties": {
      "key": {
        "type": "string",
        "maxLength": 40
      },
      "label": {
        "type": "string",
        "maxLength": 160
      },
      "label_en": {
        "type": "string",
        "maxLength": 160
      }
    }
  },
  "NotifyEvent": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "label",
      "label_en",
      "description",
      "description_en",
      "user_email_allowed",
      "variables"
    ],
    "properties": {
      "default_template": {
        "$ref": "#/components/schemas/NotifyTemplate"
      },
      "id": {
        "type": "string",
        "maxLength": 40
      },
      "label": {
        "type": "string",
        "maxLength": 160
      },
      "label_en": {
        "type": "string",
        "maxLength": 160
      },
      "description": {
        "type": "string",
        "maxLength": 512
      },
      "description_en": {
        "type": "string",
        "maxLength": 512
      },
      "user_email_allowed": {
        "type": "boolean"
      },
      "variables": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NotifyVariable"
        },
        "maxItems": 32
      }
    }
  },
  "MenuRoleAssignmentInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "version",
      "role_ids",
      "expected_role_ids"
    ],
    "properties": {
      "version": {
        "type": "integer",
        "minimum": 1
      },
      "role_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      },
      "expected_role_ids": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "maxItems": 2048,
        "uniqueItems": true
      }
    }
  },
  "ClientTokenPair": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "access_token": {
        "type": "string",
        "maxLength": 4096
      },
      "refresh_token": {
        "type": "string",
        "maxLength": 128
      },
      "token_type": {
        "type": "string",
        "enum": [
          "Bearer"
        ]
      },
      "expires_in": {
        "type": "integer",
        "minimum": 1
      },
      "refresh_expires_at": {
        "type": "integer"
      },
      "user": {
        "$ref": "#/components/schemas/User"
      }
    },
    "required": [
      "access_token",
      "refresh_token",
      "token_type",
      "expires_in",
      "refresh_expires_at",
      "user"
    ]
  },
  "ClientTokenLogin": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "tokens": {
        "$ref": "#/components/schemas/ClientTokenPair"
      },
      "mfa_required": {
        "type": "boolean"
      },
      "challenge_token": {
        "type": "string",
        "maxLength": 128
      }
    },
    "required": [
      "mfa_required"
    ]
  },
  "ClientTokenMFAInput": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "challenge_token": {
        "type": "string",
        "maxLength": 128,
        "minLength": 43
      },
      "code": {
        "type": "string",
        "maxLength": 128,
        "minLength": 1
      }
    },
    "required": [
      "challenge_token",
      "code"
    ]
  },
  "RefreshTokenInput": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "refresh_token": {
        "type": "string",
        "maxLength": 128,
        "minLength": 43
      }
    },
    "required": [
      "refresh_token"
    ]
  },
  "PersonalTokenInput": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 80
      },
      "role_id": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      },
      "expires_in_days": {
        "type": "integer",
        "enum": [
          0,
          1,
          7,
          30,
          90
        ]
      },
      "remark": {
        "type": "string",
        "maxLength": 500
      }
    },
    "required": [
      "name",
      "role_id",
      "expires_in_days",
      "remark"
    ]
  },
  "PersonalToken": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "name": {
        "type": "string",
        "maxLength": 80
      },
      "created_at": {
        "type": "integer"
      },
      "expires_at": {
        "type": "integer"
      },
      "last_used_at": {
        "type": "integer"
      },
      "revoked": {
        "type": "boolean"
      },
      "user_id": {
        "type": "string",
        "maxLength": 80
      },
      "username": {
        "type": "string",
        "maxLength": 80
      },
      "role_id": {
        "type": "string",
        "maxLength": 80
      },
      "role_name": {
        "type": "string",
        "maxLength": 80
      },
      "remark": {
        "type": "string",
        "maxLength": 500
      }
    },
    "required": [
      "id",
      "name",
      "created_at",
      "expires_at",
      "last_used_at",
      "revoked",
      "user_id",
      "username",
      "role_id",
      "role_name",
      "remark"
    ]
  },
  "PersonalTokenCreated": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "token": {
        "type": "string",
        "maxLength": 128
      },
      "credential": {
        "$ref": "#/components/schemas/PersonalToken"
      }
    },
    "required": [
      "token",
      "credential"
    ]
  },
  "PersonalTokenList": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PersonalToken"
        }
      },
      "total": {
        "type": "integer"
      },
      "page": {
        "type": "integer"
      },
      "page_size": {
        "type": "integer"
      }
    },
    "required": [
      "items",
      "total",
      "page",
      "page_size"
    ]
  },
  "ClientTokenPairResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/ClientTokenPair"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "ClientTokenLoginResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/ClientTokenLogin"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "PersonalTokenCreatedResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/PersonalTokenCreated"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "PersonalTokenListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/PersonalTokenList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "PersonalTokenRenewInput": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "expires_in_days": {
        "type": "integer",
        "enum": [
          0,
          1,
          7,
          30,
          90
        ]
      }
    },
    "required": [
      "expires_in_days"
    ]
  },
  "AdminPersonalTokenInput": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 80
      },
      "role_id": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      },
      "expires_in_days": {
        "type": "integer",
        "enum": [
          0,
          1,
          7,
          30,
          90
        ]
      },
      "remark": {
        "type": "string",
        "maxLength": 500
      },
      "user_id": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      }
    },
    "required": [
      "name",
      "role_id",
      "expires_in_days",
      "remark",
      "user_id"
    ]
  },
  "InboxAction": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "label"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "label": {
        "type": "string",
        "maxLength": 32
      },
      "href": {
        "type": "string",
        "maxLength": 512
      }
    }
  },
  "McpLimits": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "default_timeout_seconds",
      "max_request_bytes",
      "max_result_bytes",
      "global_concurrency",
      "user_concurrency",
      "credential_concurrency",
      "user_calls_per_minute",
      "credential_calls_per_minute",
      "log_retention_days"
    ],
    "properties": {
      "default_timeout_seconds": {
        "type": "integer",
        "minimum": 1,
        "maximum": 120
      },
      "max_request_bytes": {
        "type": "integer",
        "minimum": 1024,
        "maximum": 4194304
      },
      "max_result_bytes": {
        "type": "integer",
        "minimum": 1024,
        "maximum": 1048576
      },
      "global_concurrency": {
        "type": "integer",
        "minimum": 1,
        "maximum": 256
      },
      "user_concurrency": {
        "type": "integer",
        "minimum": 1,
        "maximum": 32
      },
      "credential_concurrency": {
        "type": "integer",
        "minimum": 1,
        "maximum": 16
      },
      "user_calls_per_minute": {
        "type": "integer",
        "minimum": 1,
        "maximum": 10000
      },
      "credential_calls_per_minute": {
        "type": "integer",
        "minimum": 1,
        "maximum": 10000
      },
      "log_retention_days": {
        "type": "integer",
        "minimum": 1,
        "maximum": 180
      }
    }
  },
  "McpOauthAuthorizeView": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "client_id",
      "client_name",
      "scopes",
      "roles",
      "resource"
    ],
    "properties": {
      "client_id": {
        "type": "string",
        "maxLength": 64
      },
      "client_name": {
        "type": "string",
        "maxLength": 80
      },
      "scopes": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 32
        }
      },
      "roles": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/RoleOption"
        }
      },
      "resource": {
        "type": "string",
        "maxLength": 2048
      },
      "state": {
        "type": "string",
        "maxLength": 256
      }
    }
  },
  "McpOauthAuthorizeViewResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpOauthAuthorizeView"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpOauthConsentInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "client_id",
      "redirect_uri",
      "role_id"
    ],
    "properties": {
      "client_id": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      },
      "redirect_uri": {
        "type": "string",
        "minLength": 1,
        "maxLength": 2048
      },
      "scope": {
        "type": "string",
        "maxLength": 200
      },
      "state": {
        "type": "string",
        "maxLength": 256
      },
      "code_challenge": {
        "type": "string",
        "maxLength": 128
      },
      "code_challenge_method": {
        "type": "string",
        "maxLength": 16
      },
      "resource": {
        "type": "string",
        "maxLength": 2048
      },
      "role_id": {
        "type": "string",
        "minLength": 1,
        "maxLength": 80
      }
    }
  },
  "McpOauthConsentResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "redirect_uri",
      "expires_in"
    ],
    "properties": {
      "redirect_uri": {
        "type": "string",
        "maxLength": 2400
      },
      "expires_in": {
        "type": "integer",
        "minimum": 1,
        "maximum": 600
      }
    }
  },
  "McpOauthConsentResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpOauthConsentResult"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpOauthGrant": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "client_id",
      "client_name",
      "role_id",
      "role_name",
      "scopes",
      "created_at",
      "last_used_at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "client_id": {
        "type": "string",
        "maxLength": 64
      },
      "client_name": {
        "type": "string",
        "maxLength": 80
      },
      "role_id": {
        "type": "string",
        "maxLength": 80
      },
      "role_name": {
        "type": "string",
        "maxLength": 80
      },
      "scopes": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 32
        }
      },
      "created_at": {
        "type": "integer"
      },
      "last_used_at": {
        "type": "integer"
      }
    }
  },
  "McpOauthGrantList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/McpOauthGrant"
        }
      }
    }
  },
  "McpOauthGrantListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpOauthGrantList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpOauthClient": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "client_type",
      "redirect_uris",
      "enabled",
      "has_secret",
      "version",
      "created_at",
      "updated_at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "name": {
        "type": "string",
        "maxLength": 80
      },
      "client_type": {
        "type": "string",
        "maxLength": 16
      },
      "redirect_uris": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 2048
        }
      },
      "enabled": {
        "type": "boolean"
      },
      "has_secret": {
        "type": "boolean"
      },
      "version": {
        "type": "integer",
        "minimum": 1
      },
      "created_at": {
        "type": "integer"
      },
      "updated_at": {
        "type": "integer"
      }
    }
  },
  "McpOauthClientList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/McpOauthClient"
        }
      }
    }
  },
  "McpOauthClientListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpOauthClientList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpOauthClientCreateInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "client_type",
      "redirect_uris"
    ],
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 80
      },
      "client_type": {
        "type": "string",
        "enum": [
          "public",
          "confidential"
        ]
      },
      "redirect_uris": {
        "type": "array",
        "minItems": 1,
        "maxItems": 10,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 2048
        }
      }
    }
  },
  "McpOauthClientCreated": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "client",
      "secret"
    ],
    "properties": {
      "client": {
        "$ref": "#/components/schemas/McpOauthClient"
      },
      "secret": {
        "type": "string",
        "maxLength": 128
      }
    }
  },
  "McpOauthClientCreatedResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpOauthClientCreated"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpOauthClientUpdateInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "redirect_uris",
      "enabled",
      "expected_version"
    ],
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 80
      },
      "redirect_uris": {
        "type": "array",
        "minItems": 1,
        "maxItems": 10,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 2048
        }
      },
      "enabled": {
        "type": "boolean"
      },
      "expected_version": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "McpOauthClientResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpOauthClient"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpOauthClientSecret": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "secret"
    ],
    "properties": {
      "secret": {
        "type": "string",
        "minLength": 1,
        "maxLength": 128
      }
    }
  },
  "McpOauthClientSecretResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpOauthClientSecret"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpOauthAdminGrant": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "user_id",
      "username",
      "role_id",
      "role_name",
      "scopes",
      "created_at",
      "last_used_at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "user_id": {
        "type": "string",
        "maxLength": 64
      },
      "username": {
        "type": "string",
        "maxLength": 64
      },
      "role_id": {
        "type": "string",
        "maxLength": 80
      },
      "role_name": {
        "type": "string",
        "maxLength": 80
      },
      "scopes": {
        "type": "array",
        "items": {
          "type": "string",
          "maxLength": 32
        }
      },
      "created_at": {
        "type": "integer"
      },
      "last_used_at": {
        "type": "integer"
      }
    }
  },
  "McpOauthAdminGrantList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/McpOauthAdminGrant"
        }
      }
    }
  },
  "McpOauthAdminGrantListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpOauthAdminGrantList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpConfig": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "revision",
      "enabled",
      "pat_enabled",
      "oauth_enabled",
      "write_enabled",
      "endpoint",
      "supported_protocols",
      "implemented_capabilities",
      "limits",
      "allowed_origins"
    ],
    "properties": {
      "revision": {
        "type": "integer",
        "minimum": 0
      },
      "enabled": {
        "type": "boolean"
      },
      "pat_enabled": {
        "type": "boolean"
      },
      "oauth_enabled": {
        "type": "boolean"
      },
      "write_enabled": {
        "type": "boolean"
      },
      "endpoint": {
        "type": "string",
        "maxLength": 2048
      },
      "supported_protocols": {
        "type": "array",
        "maxItems": 8,
        "items": {
          "type": "string",
          "maxLength": 16
        }
      },
      "implemented_capabilities": {
        "type": "array",
        "maxItems": 8,
        "items": {
          "type": "string",
          "maxLength": 32
        }
      },
      "limits": {
        "$ref": "#/components/schemas/McpLimits"
      },
      "allowed_origins": {
        "type": "string",
        "maxLength": 2048
      }
    }
  },
  "McpConfigResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpConfig"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpConfigPatch": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "expected_revision"
    ],
    "properties": {
      "expected_revision": {
        "type": "integer",
        "minimum": 0
      },
      "enabled": {
        "type": "boolean"
      },
      "pat_enabled": {
        "type": "boolean"
      },
      "oauth_enabled": {
        "type": "boolean"
      },
      "write_enabled": {
        "type": "boolean"
      },
      "default_timeout_seconds": {
        "type": "integer",
        "minimum": 1,
        "maximum": 120
      },
      "max_request_bytes": {
        "type": "integer",
        "minimum": 1024,
        "maximum": 4194304
      },
      "max_result_bytes": {
        "type": "integer",
        "minimum": 1024,
        "maximum": 1048576
      },
      "global_concurrency": {
        "type": "integer",
        "minimum": 1,
        "maximum": 256
      },
      "user_concurrency": {
        "type": "integer",
        "minimum": 1,
        "maximum": 32
      },
      "credential_concurrency": {
        "type": "integer",
        "minimum": 1,
        "maximum": 16
      },
      "user_calls_per_minute": {
        "type": "integer",
        "minimum": 1,
        "maximum": 10000
      },
      "credential_calls_per_minute": {
        "type": "integer",
        "minimum": 1,
        "maximum": 10000
      },
      "log_retention_days": {
        "type": "integer",
        "minimum": 1,
        "maximum": 180
      },
      "allowed_origins": {
        "type": "string",
        "maxLength": 2048
      }
    }
  },
  "McpPolicy": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "enabled",
      "accepted_fingerprint",
      "accepted_version",
      "version"
    ],
    "properties": {
      "enabled": {
        "type": "boolean"
      },
      "accepted_fingerprint": {
        "type": "string",
        "maxLength": 64
      },
      "accepted_version": {
        "type": "string",
        "maxLength": 32
      },
      "version": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "McpTool": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "module",
      "version",
      "impl_version",
      "title_zh",
      "title_en",
      "description_zh",
      "description_en",
      "operation_ids",
      "effect",
      "confirmation",
      "fingerprint",
      "policy",
      "state"
    ],
    "properties": {
      "name": {
        "type": "string",
        "maxLength": 96
      },
      "module": {
        "type": "string",
        "maxLength": 64
      },
      "version": {
        "type": "string",
        "maxLength": 32
      },
      "impl_version": {
        "type": "string",
        "maxLength": 32
      },
      "title_zh": {
        "type": "string",
        "maxLength": 120
      },
      "title_en": {
        "type": "string",
        "maxLength": 120
      },
      "description_zh": {
        "type": "string",
        "maxLength": 2000
      },
      "description_en": {
        "type": "string",
        "maxLength": 2000
      },
      "operation_ids": {
        "type": "array",
        "maxItems": 16,
        "items": {
          "type": "string",
          "maxLength": 128
        }
      },
      "effect": {
        "type": "string",
        "enum": [
          "read",
          "write",
          "destructive"
        ]
      },
      "confirmation": {
        "type": "string",
        "enum": [
          "none",
          "required"
        ]
      },
      "fingerprint": {
        "type": "string",
        "maxLength": 64
      },
      "policy": {
        "$ref": "#/components/schemas/McpPolicy"
      },
      "state": {
        "type": "string",
        "enum": [
          "unreviewed",
          "disabled",
          "open",
          "needs_review",
          "module_missing"
        ]
      }
    }
  },
  "McpToolResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpTool"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpToolList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total"
    ],
    "properties": {
      "items": {
        "type": "array",
        "maxItems": 100,
        "items": {
          "$ref": "#/components/schemas/McpTool"
        }
      },
      "total": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "McpToolListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpToolList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpPolicyPatch": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "expected_version",
      "expected_fingerprint",
      "enabled"
    ],
    "properties": {
      "expected_version": {
        "type": "integer",
        "minimum": 0
      },
      "expected_fingerprint": {
        "type": "string",
        "minLength": 64,
        "maxLength": 64
      },
      "enabled": {
        "type": "boolean"
      }
    }
  },
  "McpCall": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "request_id",
      "started_at",
      "finished_at",
      "duration_ms",
      "status",
      "error_code",
      "actor_id",
      "actor_name",
      "credential_name",
      "credential_deleted",
      "role_id",
      "auth_method",
      "kind",
      "name",
      "capability_version",
      "policy_revision",
      "protocol_version",
      "client_name",
      "client_version"
    ],
    "properties": {
      "request_id": {
        "type": "string",
        "maxLength": 64
      },
      "started_at": {
        "type": "integer"
      },
      "finished_at": {
        "type": "integer"
      },
      "duration_ms": {
        "type": "integer",
        "minimum": 0
      },
      "status": {
        "type": "string",
        "maxLength": 16
      },
      "error_code": {
        "type": "string",
        "maxLength": 128
      },
      "actor_id": {
        "type": "string",
        "maxLength": 64
      },
      "actor_name": {
        "type": "string",
        "maxLength": 80
      },
      "credential_name": {
        "type": "string",
        "maxLength": 80
      },
      "credential_deleted": {
        "type": "boolean"
      },
      "role_id": {
        "type": "string",
        "maxLength": 64
      },
      "auth_method": {
        "type": "string",
        "maxLength": 16
      },
      "kind": {
        "type": "string",
        "maxLength": 16
      },
      "name": {
        "type": "string",
        "maxLength": 128
      },
      "capability_version": {
        "type": "string",
        "maxLength": 32
      },
      "policy_revision": {
        "type": "integer",
        "minimum": 0
      },
      "protocol_version": {
        "type": "string",
        "maxLength": 16
      },
      "client_name": {
        "type": "string",
        "maxLength": 80
      },
      "client_version": {
        "type": "string",
        "maxLength": 40
      }
    }
  },
  "McpCallList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "page",
      "page_size"
    ],
    "properties": {
      "items": {
        "type": "array",
        "maxItems": 100,
        "items": {
          "$ref": "#/components/schemas/McpCall"
        }
      },
      "total": {
        "type": "integer",
        "minimum": 0
      },
      "page": {
        "type": "integer",
        "minimum": 1
      },
      "page_size": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "McpCallListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpCallList"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpCallResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpCall"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "McpAccessInfo": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "enabled",
      "endpoint",
      "supported_protocols",
      "access_granted"
    ],
    "properties": {
      "enabled": {
        "type": "boolean"
      },
      "endpoint": {
        "type": "string",
        "maxLength": 2048
      },
      "supported_protocols": {
        "type": "array",
        "maxItems": 8,
        "items": {
          "type": "string",
          "maxLength": 16
        }
      },
      "access_granted": {
        "type": "boolean"
      }
    }
  },
  "McpAccessInfoResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/McpAccessInfo"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "SettingOption": {
    "type": "object",
    "required": [
      "value",
      "label",
      "label_en"
    ],
    "properties": {
      "value": {
        "type": "string"
      },
      "label": {
        "type": "string"
      },
      "label_en": {
        "type": "string"
      }
    }
  },
  "SettingGroup": {
    "type": "object",
    "required": [
      "id",
      "label",
      "label_en",
      "description",
      "description_en",
      "order"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "label": {
        "type": "string"
      },
      "label_en": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "description_en": {
        "type": "string"
      },
      "order": {
        "type": "integer"
      }
    }
  },
  "FileCatalogEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "file",
      "purpose",
      "directory",
      "referenced",
      "file_key",
      "storage_path",
      "etag",
      "creator_name",
      "creator_username"
    ],
    "properties": {
      "file": {
        "$ref": "#/components/schemas/FileEntry"
      },
      "purpose": {
        "type": "string",
        "maxLength": 32
      },
      "directory": {
        "type": "string",
        "maxLength": 512
      },
      "referenced": {
        "type": "boolean"
      },
      "file_key": {
        "type": "string",
        "maxLength": 1024
      },
      "storage_path": {
        "type": "string",
        "maxLength": 1200
      },
      "etag": {
        "type": "string",
        "maxLength": 200
      },
      "creator_name": {
        "type": "string",
        "maxLength": 128
      },
      "creator_username": {
        "type": "string",
        "maxLength": 128
      }
    }
  },
  "FileCatalogList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "page",
      "page_size"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/FileCatalogEntry"
        }
      },
      "total": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "page": {
        "type": "integer",
        "minimum": 1,
        "maximum": 9007199254740991
      },
      "page_size": {
        "type": "integer",
        "minimum": 1,
        "maximum": 50
      }
    }
  },
  "FileCatalogListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/FileCatalogList"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      },
      "message": {
        "type": "string"
      }
    }
  },
  "StorageMigrationCreateInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "target_location_id"
    ],
    "properties": {
      "source_location_id": {
        "type": "string",
        "maxLength": 64
      },
      "target_location_id": {
        "type": "string",
        "maxLength": 64,
        "minLength": 1
      }
    }
  },
  "StorageMigrationSummaryItem": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "location_id",
      "provider",
      "name",
      "file_count",
      "total_size"
    ],
    "properties": {
      "location_id": {
        "type": "string",
        "maxLength": 80
      },
      "provider": {
        "type": "string",
        "maxLength": 16
      },
      "name": {
        "type": "string",
        "maxLength": 80
      },
      "file_count": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "total_size": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      }
    }
  },
  "StorageMigrationSummary": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "active_location_id",
      "items"
    ],
    "properties": {
      "active_location_id": {
        "type": "string",
        "maxLength": 80
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/StorageMigrationSummaryItem"
        }
      }
    }
  },
  "StorageMigrationSummaryResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/StorageMigrationSummary"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      },
      "message": {
        "type": "string"
      }
    }
  },
  "StorageMigrationFailure": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "file_id",
      "original_name",
      "reason",
      "created_at"
    ],
    "properties": {
      "file_id": {
        "type": "string",
        "maxLength": 80
      },
      "original_name": {
        "type": "string",
        "maxLength": 255
      },
      "reason": {
        "type": "string",
        "maxLength": 64
      },
      "created_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      }
    }
  },
  "StorageMigrationJob": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "source_location_id",
      "target_location_id",
      "status",
      "mode",
      "activate_on_complete",
      "total_count",
      "succeeded_count",
      "failed_count",
      "created_by",
      "created_at",
      "updated_at",
      "finished_at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 80
      },
      "source_location_id": {
        "type": "string",
        "maxLength": 80
      },
      "target_location_id": {
        "type": "string",
        "maxLength": 80
      },
      "status": {
        "type": "string",
        "enum": [
          "running",
          "paused",
          "completed",
          "failed",
          "cancelled"
        ]
      },
      "mode": {
        "type": "string",
        "enum": [
          "scan",
          "retry"
        ]
      },
      "activate_on_complete": {
        "type": "boolean"
      },
      "total_count": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "succeeded_count": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "failed_count": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "created_by": {
        "type": "string",
        "maxLength": 80
      },
      "created_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "updated_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "finished_at": {
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "failures": {
        "type": "array",
        "maxItems": 100,
        "items": {
          "$ref": "#/components/schemas/StorageMigrationFailure"
        }
      }
    }
  },
  "StorageMigrationJobResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/StorageMigrationJob"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      },
      "message": {
        "type": "string"
      }
    }
  },
  "StorageMigrationCurrent": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "job": {
        "$ref": "#/components/schemas/StorageMigrationJob"
      }
    }
  },
  "StorageMigrationCurrentResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/StorageMigrationCurrent"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      },
      "message": {
        "type": "string"
      }
    }
  },
  "StorageMigrationList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "maxItems": 20,
        "items": {
          "$ref": "#/components/schemas/StorageMigrationJob"
        }
      }
    }
  },
  "StorageMigrationListResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string",
        "maxLength": 64
      },
      "data": {
        "$ref": "#/components/schemas/StorageMigrationList"
      },
      "request_id": {
        "type": "string",
        "maxLength": 64
      },
      "message": {
        "type": "string"
      }
    }
  },
  "DashboardQuery": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "days",
      "search",
      "status",
      "page"
    ],
    "properties": {
      "days": {
        "type": "integer",
        "enum": [
          7,
          30,
          90
        ]
      },
      "search": {
        "type": "string",
        "maxLength": 128
      },
      "status": {
        "type": "string",
        "enum": [
          "",
          "normal",
          "attention"
        ]
      },
      "page": {
        "type": "integer",
        "minimum": 1,
        "maximum": 100000
      }
    }
  },
  "DashboardActivity": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "date",
      "count",
      "attention"
    ],
    "properties": {
      "date": {
        "type": "string"
      },
      "count": {
        "type": "integer",
        "minimum": 0
      },
      "attention": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "DashboardAction": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "action",
      "count"
    ],
    "properties": {
      "action": {
        "type": "string"
      },
      "count": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "NoteOverviewDay": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "date",
      "created",
      "updated"
    ],
    "properties": {
      "date": {
        "type": "string"
      },
      "created": {
        "type": "integer",
        "minimum": 0
      },
      "updated": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "NoteOverviewRecent": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "title",
      "status",
      "updated_at"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "status": {
        "type": "string",
        "enum": [
          "open",
          "done"
        ]
      },
      "updated_at": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "NoteOverview": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "days",
      "generated_at",
      "total",
      "open",
      "done",
      "created",
      "previous_created",
      "updated",
      "previous_updated",
      "activity",
      "recent"
    ],
    "properties": {
      "days": {
        "type": "integer"
      },
      "generated_at": {
        "type": "integer",
        "minimum": 0
      },
      "total": {
        "type": "integer",
        "minimum": 0
      },
      "open": {
        "type": "integer",
        "minimum": 0
      },
      "done": {
        "type": "integer",
        "minimum": 0
      },
      "created": {
        "type": "integer",
        "minimum": 0
      },
      "previous_created": {
        "type": "integer",
        "minimum": 0
      },
      "updated": {
        "type": "integer",
        "minimum": 0
      },
      "previous_updated": {
        "type": "integer",
        "minimum": 0
      },
      "activity": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NoteOverviewDay"
        }
      },
      "recent": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NoteOverviewRecent"
        }
      }
    }
  },
  "NoteOverviewResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/NoteOverview"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "UserAccessScope": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "permission",
      "all",
      "department_ids"
    ],
    "properties": {
      "permission": {
        "type": "string"
      },
      "all": {
        "type": "boolean"
      },
      "department_ids": {
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    }
  },
  "UserAccess": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "user",
      "roles",
      "scopes",
      "login_allowed",
      "user_navigation",
      "administrator_navigation"
    ],
    "properties": {
      "user": {
        "$ref": "#/components/schemas/User"
      },
      "roles": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Role"
        }
      },
      "scopes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/UserAccessScope"
        }
      },
      "login_allowed": {
        "type": "boolean"
      },
      "user_navigation": {
        "$ref": "#/components/schemas/Navigation"
      },
      "administrator_navigation": {
        "$ref": "#/components/schemas/Navigation"
      }
    }
  },
  "UserAccessResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/UserAccess"
      },
      "request_id": {
        "type": "string"
      }
    }
  },
  "DepartmentLeader": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "username",
      "display_name",
      "status"
    ],
    "properties": {
      "id": {
        "type": "string",
        "maxLength": 64
      },
      "username": {
        "type": "string",
        "maxLength": 64
      },
      "display_name": {
        "type": "string",
        "maxLength": 80
      },
      "status": {
        "type": "string"
      }
    }
  },
  "DepartmentLeaderOptions": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "page",
      "page_size"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DepartmentLeader"
        }
      },
      "total": {
        "type": "integer"
      },
      "page": {
        "type": "integer"
      },
      "page_size": {
        "type": "integer"
      }
    }
  },
  "DepartmentLeaderOptionsResponse": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "data",
      "request_id"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "message": {
        "type": "string"
      },
      "data": {
        "$ref": "#/components/schemas/DepartmentLeaderOptions"
      },
      "request_id": {
        "type": "string"
      }
    }
  }
};
